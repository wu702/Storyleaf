// Recorded fictional 10-floor replay, preserving the original extraction and review outputs.
export default [
  {
    "turn": [
      "候车室的门敞着。",
      "铜钥匙什么时候还？",
      "芦青对小禾说：“钥匙给你，明早还我。”（心声：紫藤七号。）"
    ],
    "prior": [],
    "extraction": {
      "notes": [
        {
          "source": "S3",
          "quote": "钥匙给你，明早还我。",
          "known": [
            "芦青",
            "小禾"
          ],
          "kind": "约定",
          "mode": "state",
          "subject": "芦青",
          "target": "小禾",
          "matter": "铜钥匙归还",
          "phase": "答应",
          "value": "芦青将铜钥匙交给小禾，约定明早归还",
          "knowledge": "当面转告",
          "basis": "明示",
          "retention": "持续"
        },
        {
          "source": "S3",
          "quote": "钥匙给你，明早还我。",
          "known": [
            "芦青",
            "小禾"
          ],
          "kind": "物品",
          "mode": "event",
          "subject": "小禾",
          "value": "铜钥匙由芦青交给小禾持有",
          "knowledge": "直接见闻",
          "basis": "明示",
          "retention": "持续"
        }
      ]
    },
    "review": null
  },
  {
    "turn": [
      "“好，我会按时还。请再告诉我刚才说的归还时间。”",
      "芦青把铜钥匙交到小禾手里。芦青对小禾说：“明早在值班台还我。”"
    ],
    "prior": [
      {
        "id": "P1",
        "kind": "事项",
        "value": "钥匙给你，明早还我。"
      },
      {
        "id": "P2",
        "kind": "发言",
        "value": "芦青对小禾说：钥匙给你，明早还我。"
      }
    ],
    "extraction": {
      "notes": [
        {
          "source": "S1",
          "quote": "“好，我会按时还。请再告诉我刚才说的归还时间。”",
          "kind": "发言",
          "mode": "event",
          "subject": "小禾",
          "value": "小禾答应按时归还铜钥匙，并请芦青再确认归还时间。",
          "known": [
            "小禾",
            "芦青"
          ],
          "knowledge": "当面转告",
          "speaker": "小禾",
          "target": "芦青"
        },
        {
          "source": "S2",
          "quote": "芦青把铜钥匙交到小禾手里。",
          "kind": "行动",
          "mode": "event",
          "subject": "芦青",
          "target": "小禾",
          "value": "芦青将铜钥匙实际交给小禾持有。",
          "known": [
            "芦青",
            "小禾"
          ],
          "knowledge": "直接见闻",
          "slot": "铜钥匙持有人",
          "dependsOn": [
            "P1"
          ]
        },
        {
          "source": "S2",
          "quote": "明早在值班台还我。",
          "kind": "约定",
          "mode": "event",
          "subject": "芦青",
          "target": "小禾",
          "condition": "明早，值班台",
          "value": "小禾须于明早在值班台将铜钥匙归还芦青。",
          "known": [
            "芦青",
            "小禾"
          ],
          "knowledge": "当面转告",
          "slot": "归还铜钥匙",
          "matter": "归还铜钥匙",
          "phase": "答应",
          "dependsOn": [
            "P1"
          ],
          "revises": "P1"
        }
      ]
    },
    "review": {
      "keep": [
        "N1",
        "N2",
        "N3"
      ],
      "add": []
    }
  },
  {
    "turn": [
      "“能改在今晚还吗？”",
      "芦青对小禾说：“可以，改在今晚。值班台不变。”"
    ],
    "prior": [
      {
        "id": "P1",
        "kind": "发言",
        "value": "芦青对小禾说：明早在值班台还我。"
      },
      {
        "id": "P2",
        "kind": "发言",
        "value": "芦青对小禾说：钥匙给你，明早还我。"
      },
      {
        "id": "P3",
        "kind": "事项",
        "value": "明早在值班台还我。"
      },
      {
        "id": "P4",
        "kind": "物品",
        "value": "由小禾持有"
      },
      {
        "id": "P5",
        "kind": "行动",
        "value": "芦青将铜钥匙实际交给小禾持有。"
      },
      {
        "id": "P6",
        "kind": "发言",
        "value": "小禾答应按时归还铜钥匙，并请芦青再确认归还时间。"
      }
    ],
    "extraction": {
      "notes": [
        {
          "source": "S1",
          "quote": "“能改在今晚还吗？”",
          "known": [
            "小禾",
            "芦青"
          ],
          "kind": "事项",
          "mode": "state",
          "subject": "小禾",
          "target": "芦青",
          "value": "小禾请求把归还铜钥匙的时间从明早改到今晚。",
          "knowledge": "当面转告",
          "topic": "归还铜钥匙",
          "phase": "改期请求",
          "dependsOn": [
            "P3"
          ]
        },
        {
          "source": "S2",
          "quote": "可以，改在今晚。值班台不变。",
          "known": [
            "芦青",
            "小禾"
          ],
          "kind": "事项",
          "mode": "state",
          "subject": "芦青",
          "target": "小禾",
          "value": "芦青同意改在今晚归还铜钥匙，地点仍为值班台。",
          "knowledge": "当面转告",
          "topic": "归还铜钥匙",
          "phase": "改期",
          "dependsOn": [
            "P3"
          ],
          "revises": "P3"
        }
      ]
    },
    "review": {
      "keep": [
        "N1",
        "N2"
      ],
      "add": []
    }
  },
  {
    "turn": [
      "“那我现在就放桌上？”",
      "芦青对小禾说：“先别放桌上。我收回今晚的安排，改成后天在值班台亲手还我。”"
    ],
    "prior": [
      {
        "id": "P1",
        "kind": "发言",
        "value": "芦青对小禾说：明早在值班台还我。"
      },
      {
        "id": "P2",
        "kind": "发言",
        "value": "芦青对小禾说：可以，改在今晚。值班台不变。"
      },
      {
        "id": "P3",
        "kind": "发言",
        "value": "芦青对小禾说：钥匙给你，明早还我。"
      },
      {
        "id": "P4",
        "kind": "事项",
        "value": "芦青同意改在今晚归还铜钥匙，地点仍为值班台。"
      },
      {
        "id": "P5",
        "kind": "物品",
        "value": "由小禾持有"
      },
      {
        "id": "P6",
        "kind": "行动",
        "value": "芦青将铜钥匙实际交给小禾持有。"
      },
      {
        "id": "P7",
        "kind": "发言",
        "value": "小禾答应按时归还铜钥匙，并请芦青再确认归还时间。"
      }
    ],
    "extraction": {
      "notes": [
        {
          "source": "S2",
          "quote": "先别放桌上。我收回今晚的安排，改成后天在值班台亲手还我。",
          "kind": "发言",
          "mode": "event",
          "subject": "芦青",
          "target": "小禾",
          "condition": "当面",
          "value": "芦青收回今晚归还的安排，改为后天在值班台亲手还她。",
          "known": [
            "芦青",
            "小禾"
          ],
          "knowledge": "当面转告"
        },
        {
          "source": "S2",
          "quote": "先别放桌上。我收回今晚的安排，改成后天在值班台亲手还我。",
          "kind": "事项",
          "mode": "state",
          "subject": "芦青",
          "target": "小禾",
          "condition": "后天",
          "value": "铜钥匙改为后天在值班台由小禾亲手归还芦青。",
          "known": [
            "芦青",
            "小禾"
          ],
          "slot": "归还铜钥匙",
          "knowledge": "当面转告",
          "topic": "归还铜钥匙",
          "phase": "改期",
          "revises": "P4"
        },
        {
          "source": "S2",
          "quote": "先别放桌上。",
          "kind": "发言",
          "mode": "event",
          "subject": "芦青",
          "target": "小禾",
          "condition": "当面",
          "value": "芦青要求小禾先不要把铜钥匙放在桌上。",
          "known": [
            "芦青",
            "小禾"
          ],
          "knowledge": "当面转告"
        }
      ]
    },
    "review": {
      "keep": [
        "N1"
      ],
      "add": []
    }
  },
  {
    "turn": [
      "到了后天，小禾在值班台把铜钥匙交到芦青手里。",
      "芦青对小禾说：“收到了，这次归还办完了。”"
    ],
    "prior": [
      {
        "id": "P1",
        "kind": "发言",
        "value": "芦青对小禾说：先别放桌上。我收回今晚的安排，改成后天在值班台亲手还我。"
      },
      {
        "id": "P2",
        "kind": "物品",
        "value": "由小禾持有"
      },
      {
        "id": "P3",
        "kind": "事项",
        "value": "铜钥匙改为后天在值班台由小禾亲手归还芦青。"
      },
      {
        "id": "P4",
        "kind": "发言",
        "value": "芦青对小禾说：明早在值班台还我。"
      },
      {
        "id": "P5",
        "kind": "行动",
        "value": "芦青将铜钥匙实际交给小禾持有。"
      },
      {
        "id": "P6",
        "kind": "发言",
        "value": "芦青对小禾说：可以，改在今晚。值班台不变。"
      },
      {
        "id": "P7",
        "kind": "发言",
        "value": "芦青对小禾说：钥匙给你，明早还我。"
      },
      {
        "id": "P8",
        "kind": "发言",
        "value": "小禾答应按时归还铜钥匙，并请芦青再确认归还时间。"
      }
    ],
    "extraction": {
      "notes": [
        {
          "source": "S1",
          "quote": "到了后天，小禾在值班台把铜钥匙交到芦青手里。",
          "known": [
            "小禾",
            "芦青"
          ],
          "kind": "行动",
          "mode": "event",
          "subject": "小禾",
          "target": "芦青",
          "value": "小禾在后天于值班台将铜钥匙亲手交还芦青。",
          "knowledge": "直接见闻",
          "slot": "归还铜钥匙",
          "dependsOn": [
            "P3",
            "P2"
          ]
        },
        {
          "source": "S1",
          "quote": "到了后天，小禾在值班台把铜钥匙交到芦青手里。",
          "known": [
            "小禾",
            "芦青"
          ],
          "kind": "物品",
          "mode": "end",
          "subject": "铜钥匙",
          "target": "",
          "value": "铜钥匙已回到芦青手中，不再由小禾持有。",
          "knowledge": "直接见闻",
          "slot": "铜钥匙持有人",
          "revises": "P2"
        },
        {
          "source": "S2",
          "quote": "收到了，这次归还办完了。",
          "known": [
            "芦青",
            "小禾"
          ],
          "kind": "事项",
          "mode": "end",
          "subject": "芦青",
          "target": "小禾",
          "value": "铜钥匙归还事项已办完结清。",
          "knowledge": "当面转告",
          "slot": "归还铜钥匙",
          "topic": "归还铜钥匙",
          "phase": "完成",
          "revises": "P3"
        }
      ]
    },
    "review": {
      "keep": [
        "N1",
        "N2",
        "N3"
      ],
      "add": []
    }
  }
];
