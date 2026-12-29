// 8 × 4 cells with 1/64 inset at every edge. Painted offline by
// tools/italian-atlas.mjs. The low-memory atlas adds two rows.
export const pattern={
  plain:0,plaster:1,wall:2,paving:3,coppi:4,timber:5,slate:6,shutter:7,
  olive:8,ocean:9,oxblood:10,hotel:11,arcade:12,door:13,glicine:14,arch:15,
  clock:16,rose:17,inn:18,cafe:19,porto:20,torri:21,portExit:22,passExit:23,
  arrival:24,summit:25,left:26,right:27,pole:28,trails:29,hairpin:30,leaves:31,
  // Physical surfaces without a painted version share the same
  // physical pitch. Compact builds map them to the preceding shelf.
  tidal:32,bark:33,setts:34,
  linen:35,boards:36,portone:37,louvre:38,shop:39,lavagna:47,
  number:48,registration:49,timetable:50,piazza:51,hull:52,firn:53,zinc:54,schist:55,
  title:56,albergo:57,caffe:58,menu:59,sos:60,ski:61,hours:62,spruce:63,
  spremute:64,corte:65,lido:66,lime:67
}

// The compact plate keeps the first 35 addresses. Beyond that point
// it folds the two towns' paint, glass and volume maps into one
// material. A cut branch never pulls in another shader or atlas.
export const pocket={
  twig:35,oak:36,ash:37,firn:38,shop:39,shopCount:6,cedar:45,crown:46,menu:47,
  unit:80,columns:8,rows:6
}
