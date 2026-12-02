export function createInbox() {
  let cursor = 0;
  let updates = [];
  return {
    push(message) {
      cursor = Math.max(Date.now(), cursor + 1);
      updates.push({ cursor, message });
      if (updates.length > 200) updates.shift();
    },
    read(acknowledged) {
      if (Number.isSafeInteger(acknowledged)) {
        cursor = Math.max(cursor, acknowledged);
        updates = updates.filter((item) => item.cursor > acknowledged);
      }
      return updates.slice(0, 8);
    },
  };
}
