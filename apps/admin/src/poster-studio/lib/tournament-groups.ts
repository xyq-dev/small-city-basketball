export type GroupArrangement = { names: string[]; groupA: string[] };

function validateArrangement(names: readonly string[], groupA: readonly string[]) {
  if (names.some((name) => !name.trim()) || new Set(names).size !== names.length) {
    throw new Error('请先删除空白或重复的球队名称，再调整分组顺序。');
  }
  if (new Set(groupA).size !== groupA.length || groupA.some((name) => !names.includes(name))) {
    throw new Error('分组名单与参赛球队不一致，请先检查球队名单。');
  }
}

/** 同组按目标序号插入；跨组交换两队所在的位置，保留两组人数。 */
export function moveGroupTeam(
  names: readonly string[],
  groupA: readonly string[],
  source: string,
  target: string,
): GroupArrangement {
  validateArrangement(names, groupA);
  if (!names.includes(source) || !names.includes(target)) throw new Error('未找到需要调整的球队。');
  const nextNames = [...names];
  const members = new Set(groupA);
  if (source !== target) {
    if (members.has(source) === members.has(target)) {
      const groupSlots = names.flatMap((name, index) =>
        members.has(name) === members.has(source) ? [index] : [],
      );
      const ordered = groupSlots.map((index) => names[index]);
      const from = ordered.indexOf(source),
        to = ordered.indexOf(target);
      ordered.splice(from, 1);
      ordered.splice(to, 0, source);
      groupSlots.forEach((slot, index) => {
        nextNames[slot] = ordered[index];
      });
    } else {
      const from = names.indexOf(source),
        to = names.indexOf(target);
      [nextNames[from], nextNames[to]] = [nextNames[to], nextNames[from]];
      const aTeam = members.has(source) ? source : target;
      const bTeam = members.has(source) ? target : source;
      members.delete(aTeam);
      members.add(bTeam);
    }
  }
  return { names: nextNames, groupA: nextNames.filter((name) => members.has(name)) };
}

export function shiftGroupTeam(
  names: readonly string[],
  groupA: readonly string[],
  source: string,
  direction: -1 | 1,
): GroupArrangement {
  validateArrangement(names, groupA);
  if (!names.includes(source)) throw new Error('未找到需要调整的球队。');
  const members = new Set(groupA);
  const group = names.filter((name) => members.has(name) === members.has(source));
  const target = group[group.indexOf(source) + direction];
  return moveGroupTeam(names, groupA, source, target ?? source);
}
