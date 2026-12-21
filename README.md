# moment-draft

旅行の写真と短い動画から、約1分の映像を作るブラウザ編集ツールの試作です。

たとえば、旅先で撮った集合写真は残して、同じ場所を映した3本の動画は1本に絞りたい。最初の案を見てから、使う場面とその前後の長さを選び直せるようにするのが目標です。

[ローカルサービス](docs/service-api.md)でサムネイルを見ながら使う場面を選び、元の音に[3曲のBGM](docs/music.md)を重ねられます。[場面を一つずつ変換](docs/render-memory.md)して書き出します。事前に `ffmpeg -hide_banner -h muxer=mp4` で `movie_timescale` が表示されるか確認してください。FFmpeg 7.1 で動作を検証しました。

原本をサービスへ送らず照合する[初期のローカル編集](docs/editor.md)も試せます。

## ブラウザで読み込みを試す

[読み込みテスト](experiments/intake.html)を直接開くか、次のコマンドで起動して [ローカルの検証画面](http://127.0.0.1:4173/intake.html) を開いてください。

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory experiments
```

1. 写真や動画を合わせて100点以内で選び、向き、色、動画の音を原本と比べます。
2. 写真や、動画を止めた位置から確認用のJPEGを切り出せます。
3. 「検証結果を保存」で、寸法や読み込み時間を記録したJSONをダウンロードします。

通常のJSONでは、元のファイル名、保存日時、ブラウザ情報を省き、素材を選択順の番号で記録します。照合用にこれらを含める場合だけ、保存前にチェックを入れてください。保存後と素材を選び直したときにチェックが外れます。

読み込みテストはブラウザ内で完結します。元の素材や保存したJSONは公開しないでください。[検証記録](docs/validation.md)には、試した形式と点数を記載しています。

### 保存内容を自動で確認する

Node.js 22 で、合成画像と読み込めない素材を使って両方の保存方法を検査します。

```sh
npm install --prefix .local/check --no-save playwright@1.62.1
.local/check/node_modules/.bin/playwright install chromium webkit
NODE_PATH="$PWD/.local/check/node_modules" node scripts/check_intake.cjs
```

## 実装を読む

[製品方針](PRODUCT.md)と、各段階で加えた変更をまとめています。5本を合わせたコードは[試作ブランチ](https://github.com/nomuman/moment-draft/tree/feat/service-ready)で確認できます。

| 段階 | 確認する点 |
| --- | --- |
| [素材の読み込み #1](https://github.com/nomuman/moment-draft/pull/1) | ブラウザが写真や動画をどう読み込むか |
| [編集と書き出し #2](https://github.com/nomuman/moment-draft/pull/2) | 場面の選び直しがMP4にどう反映されるか |
| [保存と再開 #9](https://github.com/nomuman/moment-draft/pull/9) | 編集を中断した後、何を復元するか |
| [場面候補と音楽 #13](https://github.com/nomuman/moment-draft/pull/13) | 初案をどう組み立て、映像と音を合わせるか |
| [限定試用の準備 #14](https://github.com/nomuman/moment-draft/pull/14) | 保存期限、試用範囲、コンテナでの動作をどう確かめるか |

## 試作で確かめたいこと

写真と動画を最大100点選び、1〜3分で初案を確認し、5分以内の手直しで残したい一本にできるかを測ります。いずれも検証目標です。横長の画面では、縦の写真に余白を付けて全体を収める想定です。

[アップロード時のサイズ制限](https://github.com/nomuman/moment-draft/issues/15)、[音声の長さ](https://github.com/nomuman/moment-draft/issues/16)、[中断と終了処理](https://github.com/nomuman/moment-draft/issues/17) など、実装上の課題は [Issues](https://github.com/nomuman/moment-draft/issues) で追えます。

## ライセンスと素材

コードは [Apache License 2.0](LICENSE) です。音楽や映像にはそれぞれの利用条件があります。動作報告には架空のファイル名と再現用の素材を使い、元の写真や位置情報を公開しないでください。
