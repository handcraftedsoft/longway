// Use a worktree-local optimizer, even if node_modules is a shared symlink.
// Import the config directly so Vite needn't create node_modules/.vite-temp.
import {createServer} from 'vite'
import config from '../../vite.config.js'
const options=await config({command:'serve',isPreview:false})
const port=Number(process.env.PORT||4296)
const server=await createServer({...options,configFile:false,cacheDir:'.cache/edu/vite',
  server:{...options.server,host:'127.0.0.1',port,strictPort:true,hmr:false,
    watch:null,fs:{allow:[process.cwd()]}}})
await server.listen()
server.printUrls()
