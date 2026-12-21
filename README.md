# moment-draft

旅行の写真と短い動画から、最長60秒の初案を作れるブラウザ編集ツールです。写真は3秒、動画は約6秒ずつ。残したい場面に印を付け、開始・終了を調整して、元の音とBGMを重ねたMP4を保存できます。

たとえば、集合写真1枚と電車が通り過ぎる8秒の動画なら、初案は11秒です。動画の冒頭1秒と末尾0.5秒をカットすると、9.5秒になります。候補は素材の順番と長さから作ります。表情や会話の内容は判定しません。

[製品方針と検証目標](PRODUCT.md)に、まだ測っていない処理時間や原価の仮説もまとめています。

## 試用版を起動する

Python 3.11 と、libx264・AAC・`-movie_timescale` を使える FFmpeg が必要です。FFmpeg 7.1 で動作を確認しました。`ffmpeg -hide_banner -h muxer=mp4` に `movie_timescale` が出ない場合は、FFmpeg を更新してください。

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 -m moment_draft
```

1. [編集画面](http://127.0.0.1:8770) で写真・動画を選びます。この時点ではブラウザ内で確認でき、個別に外せます。
2. 「送信して初案を作る」で、選んだファイルの名前と原本を実行中のサービスへ送ります。位置情報などが入った原本もそのまま届きます。外部のAIサービスへの送信はありません。
3. 初案を見て、使う場面を選びます。動画の開始・終了を変えたら、場面ごとに「前後を保存」を押してください。元の音に重ねるBGMは3曲から選べます。
4. 「この内容で動画を作る」でプレビューを更新します。「MP4を保存」で同じ動画をダウンロードできます。横長16:9・720p・30fpsで、縦の素材には余白を付けます。

## 保存と再開

既定の保存先は `.local/service-data` です。保存期間は作成時から既定で7日間です。`MOMENT_RETENTION_DAYS` で新しい作品の期間を1〜7日に設定できます。編集しても期限は延びません。期限後は閲覧を停止し、サービス稼働中に期限切れのコピーを順次削除します。

同じブラウザの「作品一覧」から再開できます。Cookieを削除すると作品に戻れません。送信が中断したときは、同じ原本を選んで送信してください。確認済みの部分を照合してから続けます。

Dockerでの起動、公開試用の入場制限、公開前の確認も[運用手順](docs/operations.md)にあります。公開先へのデプロイと本番運用は未実施です。[APIと制限](docs/service-api.md)、[BGMの出典](docs/music.md)、[メモリ検証の範囲](docs/render-memory.md)を別に記録しています。

実ブラウザ・実素材・Linuxコンテナでの確認と、公開前に残る判断は[公開準備の記録](docs/release-readiness.md)にまとめています。

## テスト

リポジトリのルートで、仮想環境を有効にして実行します。

```sh
python -m unittest discover -s tests -v
node --test tests/test_browser_api.cjs
```

Chromium と WebKit でも確認するには、Node.js 22 で以下を実行します。短いテスト映像とローカルサービス用の保存先を毎回一時ディレクトリに作ります。通常のサービスと同じく、保存先に10 GiB以上の余裕が必要です。素材の選択だけで書き込みが発生しないこと、2場面の調整、再読み込み、MP4の長さとフレーム数を検査します。

```sh
npm install --prefix .local/check --no-save playwright@1.62.1
.local/check/node_modules/.bin/playwright install chromium webkit
NODE_PATH="$PWD/.local/check/node_modules" node scripts/check_editor.cjs
NODE_PATH="$PWD/.local/check/node_modules" node scripts/check_intake.cjs
```

表紙の港の画像はこの画面用に生成したものです。動作報告やテスト素材には、個人の写真やファイル名を含めないでください。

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

## 実装を読む

[製品方針](PRODUCT.md)と、各段階で加えた変更をまとめています。5本を合わせたコードは[試作ブランチ](https://github.com/nomuman/moment-draft/tree/feat/service-ready)で確認できます。

| 段階 | 確認する点 |
| --- | --- |
| [素材の読み込み #1](https://github.com/nomuman/moment-draft/pull/1) | ブラウザが写真や動画をどう読み込むか |
| [編集と書き出し #2](https://github.com/nomuman/moment-draft/pull/2) | 場面の選び直しがMP4にどう反映されるか |
| [保存と再開 #9](https://github.com/nomuman/moment-draft/pull/9) | 編集を中断した後、何を復元するか |
| [場面候補と音楽 #13](https://github.com/nomuman/moment-draft/pull/13) | 初案をどう組み立て、映像と音を合わせるか |
| [限定試用の準備 #14](https://github.com/nomuman/moment-draft/pull/14) | 保存期限、試用範囲、コンテナでの動作をどう確かめるか |

## ライセンスと素材

コードは [Apache License 2.0](LICENSE) です。音楽や映像にはそれぞれの利用条件があります。動作報告には架空のファイル名と再現用の素材を使い、元の写真や位置情報を公開しないでください。
