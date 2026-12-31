// Reproducible Takram WebGPU compatibility patch for Three.js r188.
// Takram 0.19.1 still reads struct.layout.name; r188 stores the name on
// the struct function itself. Geospatial FnLayout also rejects that shape.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'

export function patchAtmosphereSource(code){
  if(!code.includes('.layout.name'))return code
  return code.replaceAll(/([A-Za-z_$][\w$]*)\.layout\.name/g,'($1.name??$1.layout?.name)')
}

export function patchGeospatialSource(code){
  if(code.includes('Drop Zone r188 struct layout'))return code
  const needle=`function Je(s) {
  if (typeof s == "string")
    return s;
  if ("layout" in s && s.layout instanceof Os) {
    if (s.layout.name == null)
      throw new Error("Struct name is required.");
    return s.layout.name;
  }
  throw new Error(\`Unsupported layout type: \${s}\`);
}`
  const patched=`function Je(s) {
  if (typeof s == "string")
    return s;
  // Drop Zone r188 struct layout: Three r188 exposes the struct name on
  // the function itself, and nodeType is "struct".
  if (typeof s == "function" && (s.nodeType === "struct" || s.layout != null || typeof s.name === "string" && s.name)) {
    const name = s.name ?? s.layout?.name;
    if (name == null)
      throw new Error("Struct name is required.");
    return name;
  }
  if ("layout" in s && s.layout instanceof Os) {
    if (s.layout.name == null)
      throw new Error("Struct name is required.");
    return s.layout.name;
  }
  throw new Error(\`Unsupported layout type: \${s}\`);
}`
  if(code.includes(needle))return code.replace(needle,patched)
  // Minified or slightly different builds: inject before the unsupported throw.
  return code.replace(
    /function (\w+)\((\w+)\) \{\n  if \(typeof \2 == "string"\)\n    return \2;\n  if \("layout" in \2 && \2\.layout instanceof (\w+)\) \{\n    if \(\2\.layout\.name == null\)\n      throw new Error\("Struct name is required\."\);\n    return \2\.layout\.name;\n  \}\n  throw new Error\(`Unsupported layout type: \$\{(\w+)\}`\);\n\}/,
    (all,fn,arg,cls)=>`function ${fn}(${arg}) {
  if (typeof ${arg} == "string")
    return ${arg};
  // Drop Zone r188 struct layout
  if (typeof ${arg} == "function" && (${arg}.nodeType === "struct" || ${arg}.layout != null || typeof ${arg}.name === "string" && ${arg}.name)) {
    const name = ${arg}.name ?? ${arg}.layout?.name;
    if (name == null)
      throw new Error("Struct name is required.");
    return name;
  }
  if ("layout" in ${arg} && ${arg}.layout instanceof ${cls}) {
    if (${arg}.layout.name == null)
      throw new Error("Struct name is required.");
    return ${arg}.layout.name;
  }
  throw new Error(\`Unsupported layout type: \${${arg}}\`);
}`
  )
}

export function patchTakramFile(path,kind){
  if(!existsSync(path))return false
  const before=readFileSync(path,'utf8')
  const after=kind==='atmosphere'?patchAtmosphereSource(before):patchGeospatialSource(before)
  if(after===before)return false
  writeFileSync(path,after)
  return true
}

export function patchInstalledTakram(root=process.cwd()){
  const files=[
    ['atmosphere',resolve(root,'node_modules/@takram/three-atmosphere/build/webgpu.js')],
    ['atmosphere',resolve(root,'node_modules/@takram/three-atmosphere/build/webgpu.cjs')],
    ['geospatial',resolve(root,'node_modules/@takram/three-geospatial/build/webgpu.js')],
    ['geospatial',resolve(root,'node_modules/@takram/three-geospatial/build/webgpu.cjs')]
  ]
  let changed=0
  for(const [kind,path] of files)if(patchTakramFile(path,kind))changed++
  return changed
}

if(import.meta.url===`file://${process.argv[1]}`||process.argv[1]?.endsWith('patch-takram-r188.mjs')){
  const changed=patchInstalledTakram()
  if(changed)console.log('Patched Takram WebGPU builds for Three r188:',changed)
}
