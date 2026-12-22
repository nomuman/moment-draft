# moment-draft

旅の写真と動画から、最長60秒のMP4を作ります。初案を見て、残す場面とBGMを選びます。

![港の写真を3秒、電車の動画を6秒と2秒に分けて並べた編集画面](docs/editor.png)

上の例は写真3秒と動画8秒で、合計11秒。場面2の開始を1秒、場面3の終了を7.5秒にすると、9.5秒に縮まります。

## 試用版を起動する

Python 3.11 と、libx264・AAC・`-movie_timescale` を使える FFmpeg が必要です。FFmpeg 7.1 で動作を確認しました。素材の保存後も10 GiB以上の空きを確保してください。複数の FFmpeg がある場合は `MOMENT_FFMPEG` に使う実行ファイルのパスを指定してください。

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 -m moment_draft
```

1. [編集画面](http://127.0.0.1:8770)で写真・動画を選びます。「送信前の確認」で1点ずつ外せます。
2. 保存期限を確認し、「送信して初案を作る」を押します。ファイル名と、位置情報などを含む場合がある原本を実行中のサービスに送ります。外部のAIには送りません。
3. 場面ごとに開始・終了を調整し、「範囲を保存」を押します。「元に戻す」でその場面だけ取り消せます。BGMは3曲から選べます。
4. 「この内容で動画を作る」でプレビューを更新します。「MP4を保存」で同じ動画をダウンロードできます。横長16:9・720p・30fpsで、縦の素材には余白を付けます。

## 保存と再開

既定の保存先は `.local/service-data` です。保存期間は作成時から既定で7日間です。`MOMENT_RETENTION_DAYS` で新しい作品の期間を1〜7日に設定できます。編集しても期限は延びません。期限後は閲覧を停止し、サービス稼働中に期限切れのコピーを順次削除します。

同じブラウザの「作品一覧」から再開できます。Cookieを削除すると作品に戻れません。送信が中断したときは、同じ原本を選んで送信してください。確認済みの部分を照合してから続けます。

Dockerで動かす場合は[運用手順](docs/operations.md)を参照してください。公開先へのデプロイと本番運用は未実施です。

## テスト

起動用の仮想環境で実行します。画像の作成と検査には [Pillow の修正版](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9)を使います。ビルドには C コンパイラと Python・JPEG・WebP・zlib の開発用ヘッダーが必要です。

```sh
python -m pip install -r experiments/editor/requirements-test.txt
python -m unittest discover -s tests -v
node --test tests/test_browser_api.cjs
```

Chromium と WebKit でも確認するには、Node.js 22 で以下を実行します。短いテスト映像とローカルサービス用の保存先を毎回一時ディレクトリに作ります。通常のサービスと同じく、保存先に10 GiB以上の余裕が必要です。素材の選択だけで書き込みが発生しないこと、2場面の調整、再読み込み、MP4の長さとフレーム数を検査します。

```sh
npm install --prefix .local/check --no-save playwright@1.65.2
.local/check/node_modules/.bin/playwright install chromium webkit
NODE_PATH="$PWD/.local/check/node_modules" node scripts/check_editor.cjs
NODE_PATH="$PWD/.local/check/node_modules" node scripts/check_intake.cjs
```

## ブラウザで読み込みを試す

[読み込みテスト](experiments/intake.html)を直接開くか、次のコマンドで起動して [ローカルの検証画面](http://127.0.0.1:4173/intake.html) を開いてください。

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory experiments
```

1. 写真や動画を合わせて100点以内で選び、向き、色、動画の音を原本と比べます。
2. 写真や一時停止中の動画から画像を切り出し、「JPEGを保存」でダウンロードできます。
3. 「検証結果を保存（JSON）」で、寸法や読み込み時間を記録したJSONをダウンロードします。

通常のJSONでは、元のファイル名、保存日時、ブラウザ情報を省き、素材を選択順の番号で記録します。照合用にこれらを含める場合だけ、保存前にチェックを入れてください。保存後と素材を選び直したときにチェックが外れます。

読み込みテストはブラウザ内で完結します。元の素材や保存したJSONは公開しないでください。[検証記録](docs/validation.md)には、試した形式と点数を記載しています。

## 実装を読む

- [場面の選び方](moment_draft/timeline.py)と[BGMの作り方](docs/music.md)
- [APIと制限](docs/service-api.md)と[書き出し時のメモリ使用量](docs/render-memory.md)
- [公開前に確認したこと](docs/release-readiness.md)と[製品版で検証したいこと](PRODUCT.md)

<details>
<summary>変更を実装順に追う</summary>

| 段階 | 確認する点 |
| --- | --- |
| [素材の読み込み #1](https://github.com/nomuman/moment-draft/pull/1) | ブラウザが写真や動画をどう読み込むか |
| [編集と書き出し #2](https://github.com/nomuman/moment-draft/pull/2) | 場面の選び直しがMP4にどう反映されるか |
| [保存と再開 #9](https://github.com/nomuman/moment-draft/pull/9) | 編集を中断した後、何を復元するか |
| [場面候補と音楽 #13](https://github.com/nomuman/moment-draft/pull/13) | 初案をどう組み立て、映像と音を合わせるか |
| [限定試用の準備 #14](https://github.com/nomuman/moment-draft/pull/14) | 保存期限、試用範囲、コンテナでの動作をどう確かめるか |

</details>

## ライセンスと素材

コードは [Apache License 2.0](LICENSE) です。音楽や映像にはそれぞれの利用条件があります。画面例には[表紙用に生成した港の画像](https://github.com/nomuman/moment-draft/blob/feat/service-ready/moment_draft/static/ferry.webp)と[電車のサンプル動画](https://github.com/nomuman/lut_transformer/blob/main/example/assets/videos/sample.mp4)を使いました。

動作報告には架空のファイル名と再現用の素材を使い、元の写真や位置情報を公開しないでください。
