/** Conservative illustrative policy. Pure function; performs no HTTP calls. */
const safeReads = new Set(['GET','HEAD','OPTIONS'])
const mutations = new Set(['POST','PATCH','PUT','DELETE'])
export function assess(e) {
  if (!e || typeof e !== 'object' || !safeReads.has(e.method) && !mutations.has(e.method))
    return {decision:'HOLD',reason:'unknown method'}
  if (!['confirmed','not-applied','unknown','conflict'].includes(e.outcome))
    return {decision:'HOLD',reason:'missing outcome evidence'}
  if (e.outcome === 'confirmed') return Number.isInteger(e.status)&&e.status>=200&&e.status<300 ? {decision:'DONE',reason:'authoritative matching confirmation'} : {decision:'HOLD',reason:'confirmation requires a successful independent observation'}
  if (e.outcome === 'conflict') return {decision:'HOLD',reason:'conflicting evidence'}
  if (e.status === 412 || e.status === 428) return {decision:'REFRESH',reason:'precondition not satisfied'}
  if (![429,503,null].includes(e.status)) return {decision:'HOLD',reason:'outside supported retry cases'}
  if (!Number.isSafeInteger(e.now) || !Number.isSafeInteger(e.deadline) ||
      !Number.isSafeInteger(e.remaining) || e.remaining <= 0 || e.now >= e.deadline)
    return {decision:'HOLD',reason:'retry budget/deadline missing or exhausted'}
  const token=e.originalTag;
  // This intentionally accepts only the ASCII subset of valid strong ETags.
  const strong = typeof token==='string' && /^"[!#-~]*"$/.test(token)
  const guarded = ['PUT','DELETE'].includes(e.method) &&
    e.conditionalSupported === true && strong && e.currentTag === token &&
    e.samePayload === true && e.sameTarget === true
  const dedup = e.dedupContract === true && e.sameKey === true &&
    e.sameTarget === true && e.samePayload === true &&
    Number.isSafeInteger(e.keyExpiresAt) && e.keyExpiresAt > e.now
  if (!safeReads.has(e.method) && !guarded && !dedup)
    return {decision:'RECONCILE',reason:'no demonstrated repeat protection'}
  let earliest=e.now
  if (e.status===429 || e.status===503) {
    // Inputs are normalized by a trusted parser outside this evaluator.
    if (!Number.isSafeInteger(e.retryAt)) return {decision:'HOLD',reason:'missing parsed retry time'}
    earliest=Math.max(earliest,e.retryAt)
  }
  if (earliest >= e.deadline) return {decision:'HOLD',reason:'retry time outside deadline'}
  if (!safeReads.has(e.method) && !guarded && earliest >= e.keyExpiresAt)
    return {decision:'HOLD',reason:'dedup expires before retry'}
  if (earliest > e.now) return {decision:'WAIT',reason:'server delay',earliest}
  return {decision:'RETRY',reason:safeReads.has(e.method)?'safe read':guarded?'same target, payload and strong validator':'same operation protected by documented deduplication'}
}
