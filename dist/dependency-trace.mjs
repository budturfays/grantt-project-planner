export function traceNetwork(plan, id) {
  const incoming = new Map(), outgoing = new Map();
  for (const row of plan.rows) {
    const target = row.task.id;
    const links = row.edges.filter(edge => !edge.invalid && edge.source.task.id !== target);
    incoming.set(target, links);
    for (const edge of links) {
      const source = edge.source.task.id;
      if (!outgoing.has(source)) outgoing.set(source, []);
      outgoing.get(source).push({edge, row});
    }
  }
  function walk(neighbors) {
    const found = new Set([id]), queue = [id], links = new Map();
    for (const target of queue) {
      for (const {next, from, to} of neighbors(target)) {
        if (!links.has(from)) links.set(from, new Set());
        links.get(from).add(to);
        if (!found.has(next)) {
          found.add(next);
          queue.push(next);
        }
      }
    }
    found.delete(id);
    return {rows: found, links};
  }
  const before = walk(key => (incoming.get(key) ?? []).map(edge => {
    const from = edge.source.task.id;
    return {next:from, from, to:key};
  }));
  const after = walk(key => (outgoing.get(key) ?? []).map(({row}) => {
    const to = row.task.id;
    return {next:to, from:key, to};
  }));
  return {
    before:before.rows, after:after.rows, incoming:incoming.get(id) ?? [], outgoing:outgoing.get(id) ?? [],
    includes:key => key === id || before.rows.has(key) || after.rows.has(key),
    links:(from, to) => before.links.get(from)?.has(to) || after.links.get(from)?.has(to)
  };
}
