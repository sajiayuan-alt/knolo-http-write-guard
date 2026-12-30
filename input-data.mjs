/**
 * Copy a limited, pure data tree without invoking user accessors or Proxy traps.
 * This is a shape boundary for local adapters, not a hostile-JavaScript sandbox.
 */
import {types} from 'node:util'
export function plainRecord(value) {
  if (value===null || typeof value!=='object' || types.isProxy(value) || Array.isArray(value)) throw TypeError('data record required')
  const prototype=Object.getPrototypeOf(value)
  if(prototype!==Object.prototype&&prototype!==null) throw TypeError('plain data required')
  const descriptors=Object.getOwnPropertyDescriptors(value)
  const keys=Reflect.ownKeys(descriptors)
  if(keys.length>24) throw TypeError('record too large')
  const result=Object.create(null)
  for(const key of keys){
    const d=descriptors[key]
    if(typeof key!=='string'||!d.enumerable||!Object.hasOwn(d,'value')) throw TypeError('data property required')
    result[key]=d.value
  }
  return result
}
export function snapshotInput(value) {
  const stack=new Set()
  let visited=0
  function copy(v,depth){
    if(++visited>256 || depth>8)throw TypeError('data tree too large')
    if (v===null||v===undefined||typeof v==='boolean'||typeof v==='number')return v
    if(typeof v==='string'){if(v.length>8192)throw TypeError('string too large');return v}
    if(typeof v!=='object'||stack.has(v))throw TypeError('acyclic data required')
    const rec=plainRecord(v)
    stack.add(v)
    for(const k of Object.keys(rec))rec[k]=copy(rec[k],depth+1)
    stack.delete(v)
    return rec
  }
  return copy(value,0)
}
