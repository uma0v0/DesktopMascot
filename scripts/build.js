// 画面側のコードを1ファイルにまとめる
const esbuild = require('esbuild'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), jsm = path.join(root, 'node_modules/three/examples/jsm');

function replaceOnce(src, from, to) {
  if (!src.includes(from)) throw new Error('パーサーの修正箇所が見つかりません: ' + from);
  return src.replace(from, to);
}
// three.js付属のPMXパーサーの不具合を直してから使う
const patchParser = {
  name: 'patch-mmdparser',
  setup(b) {
    b.onLoad({ filter: /mmdparser\.module\.js$/ }, async (a) => {
      let s = await fs.promises.readFile(a.path, 'utf8');
      // UTF-8で保存されたPMXの文字化け
      s = s.replace(/(getTextBuffer: function \(\) \{\s*var size = this\.getUint32\(\);)/,
        `$1\nif (this.utf8) { var u = new Uint8Array(size); for (var k = 0; k < size; k++) u[k] = this.getUint8(); return new TextDecoder('utf-8').decode(u); }`);
      if (!s.includes('this.utf8')) throw new Error('getTextBufferの修正に失敗');
      s = replaceOnce(s, 'metadata.encoding = dv.getUint8();', 'metadata.encoding = dv.getUint8(); dv.utf8 = metadata.encoding === 1;');
      // PMX 2.1が誤差で弾かれる
      s = replaceOnce(s, 'metadata.version !== 2.0 && metadata.version !== 2.1', 'Math.abs(metadata.version - 2.0) > 0.01 && Math.abs(metadata.version - 2.1) > 0.01');
      // 追加UVモーフなどを読み飛ばさず位置がずれる
      s = s.replace(/\} else if \( p\.type === 4 \) \{\s*\/\/ additional uv1/,
        `} else if (p.type >= 4 && p.type <= 7) { dv.getIndex(pmx.metadata.vertexIndexSize, true); dv.getFloat32Array(4);
         } else if (p.type === 9) { dv.getIndex(pmx.metadata.morphIndexSize); dv.getFloat32();
         } else if (p.type === 10) { dv.getIndex(pmx.metadata.rigidBodyIndexSize); dv.getUint8(); dv.getFloat32Array(6);
         } else if ( p.type === 4 ) { // additional uv1`);
      if (!s.includes('p.type >= 4 && p.type <= 7')) throw new Error('モーフの修正に失敗');
      return { contents: s, loader: 'js' };
    });
  }
};
(async () => {
  await esbuild.build({ entryPoints: [path.join(root, 'src/mascot.js')], bundle: true, minify: true, legalComments: 'eof',
    format: 'iife', target: 'chrome130', outfile: path.join(root, 'app/ui/mascot.bundle.js'), plugins: [patchParser] });
  for (const f of ['ammo.wasm.js', 'ammo.wasm.wasm']) fs.copyFileSync(path.join(jsm, 'libs', f), path.join(root, 'app/ui', f));
  if (!fs.existsSync(path.join(root, 'app/models/default/default.pmx'))) require('./make-default-model.js'); // 最初に出るキャラ「ふたば」
  console.log('build ok');
})().catch((e) => { console.error(e); process.exit(1); });
