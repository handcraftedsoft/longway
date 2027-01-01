#!/bin/bash
set -euo pipefail
b="${BASISU:-basisu}"
for car in ${1:-targa gt};do
  for slot in ${2:-dye nap dials};do
    for size in '' -small;do
      if [[ "$slot" = light || "$slot" = grain ]] && [ -n "$size" ];then continue;fi
      file="build/$car-$slot$size"
      flags=""
      case "$slot" in
         grain) rate=2;flags="-linear -mip_linear" ;;
         light) rate=.72;flags="-linear -mip_linear" ;;
         nap) rate=2.28;flags="-linear -mip_linear" ;;
         dye) rate=2.45 ;;
         dials) rate=.42 ;;
      esac
      "$b" -file "$file.png" -output_file "$file.ktx2" -ktx2 -uastc -uastc_level 2 -uastc_rdo_l "$rate" -ktx2_zstandard_level 15 -mipmap -mip_filter box -max_threads 3 $flags >"$file.log" 2>&1 || { tail -7 "$file.log";exit 1; }
      ls -l "$file.ktx2"
    done
  done
done
