// 반주 mp3 + 악보 JSON → 곡 파일: node tools/pack.mjs 반주.mp3 악보.json 나올파일.mp3
// 남의 곡으로 만든 파일은 저장소에 올리지 않는다
import fs from 'node:fs';
import { pack } from '../src/songfile.mjs';
const [, , mp3, json, out] = process.argv;
fs.writeFileSync(out, pack(new Uint8Array(fs.readFileSync(mp3)), JSON.parse(fs.readFileSync(json, 'utf8'))));
