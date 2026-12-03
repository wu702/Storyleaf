"""HTTPS transport for the fixed Storyleaf repository, with credential-safe redirects."""
import hashlib
import json
import os
import subprocess
import urllib.error
import urllib.parse
import urllib.request

from release_kit import REPO, Refused, require

API = "https://api.github.com/repos/" + REPO
UPLOAD = "https://uploads.github.com/repos/" + REPO
WEB = "https://github.com/" + REPO
API_VERSION = "2022-11-28"


class Redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, url):
        dest = urllib.parse.urlsplit(url)
        allowed = (dest.hostname in {"github.com", "api.github.com", "uploads.github.com"} or
                   (dest.hostname or "").endswith(".githubusercontent.com"))
        require(dest.scheme == "https" and not dest.username and not dest.password and dest.port in (None, 443) and allowed,
                "Refused a non-GitHub or non-HTTPS redirect.")
        require(req.get_method() in ("GET", "HEAD"), "Refused to forward a mutation across a redirect.")
        redirected = super().redirect_request(req, fp, code, msg, headers, url)
        if redirected is not None:
            redirected.remove_header("Authorization")
            redirected.remove_header("Cookie")
        return redirected


def credential(mode):
    if mode == "none":
        return ""
    if mode == "env":
        value = os.environ.get("GITHUB_TOKEN", "")
    elif mode == "gcm":
        # This relies on the user's configured helper; it does not open or
        # enumerate the Windows credential store, prompt, persist or erase.
        env = dict(os.environ, GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never")
        for name in list(env):
            if name.startswith(("GIT_TRACE", "GCM_TRACE")) or name in ("GIT_CURL_VERBOSE", "GIT_ASKPASS", "SSH_ASKPASS"):
                env.pop(name, None)
        r = subprocess.run(["git", "-c", "credential.interactive=false", "-c", "core.askPass=",
                            "credential", "fill"], input=b"protocol=https\nhost=github.com\npath=wu702/Storyleaf.git\n\n",
                           stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env, timeout=25)
        require(r.returncode == 0, "An existing GitHub credential helper entry was not available.")
        fields = dict(line.split(b"=", 1) for line in r.stdout.splitlines() if b"=" in line)
        value = fields.get(b"password", b"").decode("utf-8")
    else:
        raise Refused("Unsupported credential source.")
    require(value and not any(ord(c) <= 32 for c in value), "Missing or invalid GitHub credential.")
    return value


class GitHub:
    def __init__(self, token):
        self.token = token
        self.opener = urllib.request.build_opener(Redirect())

    def _open(self, method, url, *, data=None, accept="application/vnd.github+json", content=None, auth=True,
              missing=False, binary=False, exact_bytes=None):
        headers = {"User-Agent": "Storyleaf-release-operator", "Accept": accept, "X-GitHub-Api-Version": API_VERSION}
        if content:
            headers["Content-Type"] = content
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        if auth and self.token:
            require(url == API or url.startswith((API + "/", UPLOAD + "/")), "Refused to send credentials outside fixed API endpoints.")
            req.add_unredirected_header("Authorization", "Bearer " + self.token)
        try:
            with self.opener.open(req, timeout=90) as response:
                if exact_bytes is not None:
                    raw = response.read(exact_bytes + 1)
                    require(len(raw) == exact_bytes, "Public file length differs from the reviewed package.")
                    return raw
                if binary:
                    digest = hashlib.sha256()
                    size = 0
                    while chunk := response.read(128 * 1024):
                        digest.update(chunk)
                        size += len(chunk)
                    return digest.hexdigest(), size
                blob = response.read()
                return json.loads(blob) if blob else None
        except urllib.error.HTTPError as error:
            if missing and error.code == 404:
                return None
            request_id = error.headers.get("X-GitHub-Request-Id", "")
            # Do not expose response bodies, authorization headers or signed
            # redirect URLs, including when an upload failed after being sent.
            raise Refused(f"GitHub HTTP {error.code} ({method}, request {request_id}). Re-run the same phase after inspection.") from None
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            raise Refused(f"GitHub transport did not complete ({method}, {type(error).__name__}). Re-run the same phase.") from None

    def _json(self, method, path, body=None, missing=False):
        raw = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        return self._open(method, API + path, data=raw, content="application/json" if body is not None else None, missing=missing)

    def _list(self, path):
        all_items = []
        for page in range(1, 1001):
            items = self._json("GET", path + f"?per_page=100&page={page}")
            require(isinstance(items, list), "Malformed GitHub page.")
            all_items.extend(items)
            if len(items) < 100:
                return all_items
        raise Refused("Excessively long GitHub listing.")

    def repository(self):
        return self._json("GET", "")

    def releases(self):
        return self._list("/releases")

    def latest(self):
        return self._json("GET", "/releases/latest", missing=True)

    def commit(self, oid):
        return self._json("GET", "/git/commits/" + oid)

    def tag(self, name):
        ref = self._json("GET", "/git/ref/tags/" + urllib.parse.quote(name, safe=""), missing=True)
        if ref is None:
            return None
        require(ref.get("ref") == "refs/tags/" + name, "GitHub returned a different Git ref.")
        target = ref["object"]
        raw = target["sha"]
        for _ in range(10):
            if target["type"] == "commit":
                return {"ref": raw, "commit": target["sha"]}
            require(target["type"] == "tag", "Release tag does not identify a commit.")
            target = self._json("GET", "/git/tags/" + target["sha"])["object"]
        raise Refused("Could not peel release tag.")

    def create_tag(self, name, commit):
        require(name in ("v1.1", "v1.2"), "A historical tag cannot be written.")
        return self._json("POST", "/git/refs", {"ref": "refs/tags/" + name, "sha": commit})

    def create_draft(self, payload):
        require(payload["tag_name"] == "v1.2" and payload["draft"] is True, "Only v1.2 may be created as a draft.")
        return self._json("POST", "/releases", payload)

    def update_release(self, release_id, payload):
        return self._json("PATCH", "/releases/" + str(int(release_id)), payload)

    def assets(self, release_id):
        return self._list("/releases/" + str(int(release_id)) + "/assets")

    def upload(self, release_id, name, data):
        url = UPLOAD + "/releases/" + str(int(release_id)) + "/assets?" + urllib.parse.urlencode({"name": name})
        return self._open("POST", url, data=data, content="text/plain" if name.endswith(".txt") else "application/zip")

    def rename_asset(self, aid, name):
        return self._json("PATCH", "/releases/assets/" + str(int(aid)), {"name": name})

    def delete_asset(self, aid):
        return self._json("DELETE", "/releases/assets/" + str(int(aid)))

    def download_digest(self, asset):
        return self._open("GET", API + "/releases/assets/" + str(int(asset["id"])),
                          accept="application/octet-stream", binary=True)

    def public_digest(self, tag, name):
        # Anonymous, browser-facing URL: proves the attachment is downloadable
        # by a reader without allowing a token to mask visibility problems.
        url = WEB + "/releases/download/" + urllib.parse.quote(tag, safe="") + "/" + urllib.parse.quote(name, safe="")
        return self._open("GET", url, accept="application/octet-stream", auth=False, binary=True)

    def public_bytes(self, name, size, branch_commit=None):
        if branch_commit:
            url = "https://raw.githubusercontent.com/" + REPO + "/" + branch_commit + "/release-job/kit/v1.2/" + urllib.parse.quote(name, safe="")
        else:
            url = WEB + "/releases/download/v1.2/" + urllib.parse.quote(name, safe="")
        return self._open("GET", url, accept="application/octet-stream", auth=False, exact_bytes=size)
