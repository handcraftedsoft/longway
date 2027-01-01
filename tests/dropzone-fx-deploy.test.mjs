import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {patchAtmosphereSource} from '../tools/patch-takram-r188.mjs'

function ignoredByVercel(pathname,rules){
  let ignored=false
  for(const raw of rules){
    const rule=raw.trim()
    if(!rule||rule.startsWith('#'))continue
    const negated=rule.startsWith('!')
    const pattern=negated?rule.slice(1):rule
    const hit=pattern.endsWith('/*')
      ?pathname.startsWith(pattern.slice(0,-1))&&!pathname.slice(pattern.length-1).includes('/')
      :pattern===pathname
    if(hit)ignored=!negated
  }
  return ignored
}

test('Vercel install can run the Takram postinstall patch',()=>{
  const pkg=JSON.parse(readFileSync('package.json','utf8'))
  assert.match(pkg.scripts.postinstall,/tools\/patch-takram-r188\.mjs/)
  assert.equal(existsSync('tools/patch-takram-r188.mjs'),true)
  const rules=readFileSync('.vercelignore','utf8').split(/\r?\n/)
  assert.equal(ignoredByVercel('tools/patch-takram-r188.mjs',rules),false,'preview deploy omitted the Takram postinstall patch')
  assert.equal(patchAtmosphereSource('const n = DensityProfile.layout.name'),'const n = (DensityProfile.name??DensityProfile.layout?.name)')
})
