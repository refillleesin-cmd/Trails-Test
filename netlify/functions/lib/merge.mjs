function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function deepEqual(left, right) {
  if (left === right) return true;
  if (typeof left !== typeof right || left === null || right === null) return false;
  if (Array.isArray(left)) {
    return Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => deepEqual(value, right[index]));
  }
  if (isPlainObject(left)) {
    if (!isPlainObject(right)) return false;
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    return leftKeys.length === rightKeys.length &&
      leftKeys.every((key) => Object.hasOwn(right, key) && deepEqual(left[key], right[key]));
  }
  return false;
}

function isRecordArray(value) {
  return Array.isArray(value) &&
    value.every((item) => isPlainObject(item) && typeof item.id === "string" && item.id);
}

function mergeRecordArrays(base, local, remote) {
  const baseMap = new Map(base.map((item) => [item.id, item]));
  const localMap = new Map(local.map((item) => [item.id, item]));
  const remoteMap = new Map(remote.map((item) => [item.id, item]));
  const orderedIds = [
    ...remote.map((item) => item.id),
    ...local.map((item) => item.id).filter((id) => !remoteMap.has(id))
  ];

  return orderedIds.flatMap((id) => {
    const baseValue = baseMap.get(id);
    const localValue = localMap.get(id);
    const remoteValue = remoteMap.get(id);

    if (baseValue) {
      if (!localValue && !remoteValue) return [];
      if (!localValue) return deepEqual(remoteValue, baseValue) ? [] : [remoteValue];
      if (!remoteValue) return deepEqual(localValue, baseValue) ? [] : [localValue];
      return [mergeThreeWay(baseValue, localValue, remoteValue)];
    }

    if (localValue && remoteValue) return [mergeThreeWay(undefined, localValue, remoteValue)];
    return [localValue || remoteValue];
  });
}

export function mergeThreeWay(base, local, remote) {
  if (deepEqual(local, base)) return remote;
  if (deepEqual(remote, base)) return local;
  if (deepEqual(local, remote)) return local;

  if (Array.isArray(local) && Array.isArray(remote)) {
    const baseArray = Array.isArray(base) ? base : [];
    if (isRecordArray(baseArray) && isRecordArray(local) && isRecordArray(remote)) {
      return mergeRecordArrays(baseArray, local, remote);
    }
    return local;
  }

  if (isPlainObject(local) && isPlainObject(remote)) {
    const baseObject = isPlainObject(base) ? base : {};
    const result = {};
    const keys = new Set([
      ...Object.keys(baseObject),
      ...Object.keys(remote),
      ...Object.keys(local)
    ]);

    for (const key of keys) {
      const inBase = Object.hasOwn(baseObject, key);
      const inLocal = Object.hasOwn(local, key);
      const inRemote = Object.hasOwn(remote, key);

      if (inBase && !inLocal && !inRemote) continue;
      if (inBase && !inLocal) {
        if (!deepEqual(remote[key], baseObject[key])) result[key] = remote[key];
        continue;
      }
      if (inBase && !inRemote) {
        if (!deepEqual(local[key], baseObject[key])) result[key] = local[key];
        continue;
      }
      if (!inLocal) {
        result[key] = remote[key];
        continue;
      }
      if (!inRemote) {
        result[key] = local[key];
        continue;
      }
      result[key] = mergeThreeWay(baseObject[key], local[key], remote[key]);
    }
    return result;
  }

  return local;
}
