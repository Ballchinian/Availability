export function moved(update, by = null) {
    return { ...update, $set: { ...update.$set, revBy: by }, $inc: { rev: 1 } };
}
