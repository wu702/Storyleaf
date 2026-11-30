// The four main category IDs come from Pathweaver. See licenses/Pathweaver-MIT.txt.
export const genres = Object.freeze({
    context: '顺势',
    twist: '转折',
    character: '新人物',
    explicit: '成人',
    director: '导演',
});

export const categories = genres;

export function categoryFor(value) {
    return Object.hasOwn(categories, value) ? value : 'context';
}
