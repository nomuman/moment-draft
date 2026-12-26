# moment-draft

**[6秒を選ぶ / Download the six-second editor](https://github.com/nomuman/moment-draft/raw/refs/heads/main/seconds.html)**

Open the downloaded HTML offline. Pause your own video on a moment worth keeping. Preview the cut silently. Try the opposite extreme without moving the original playhead. Save three stills with their timestamps as one PNG.

保存したHTMLをブラウザで開き、手元の動画で「この一瞬を残す」を押します。振り向くまでを見せるか、そのあとの余韻を残すか。真ん中の一枚を固定したまま、前後あわせて最長6秒の案を比べられます。「この区間を無音で試写」で動きを確かめ、「前寄り・後寄りを切り替える」で両端の案を行き来できます。短い動画など区間が一つしかないときは切り替えできません。動画の送信はありません。保存したPNGには顔や場所も写ります。

## MP4に書き出すには

旅の写真と動画を選ぶと、最長60秒の初案ができます。場面を候補と差し替え、前後を切り、BGMを選んで、最長120秒のMP4に書き出せます。

このブランチの[6秒の見本作り](seconds.html)は無音の試写と静止画の比較用です。[製品方針](PRODUCT.md)に沿って動画を編集するには[試用版](https://github.com/nomuman/moment-draft/tree/feat/service-ready)を使います。

![港の写真を3秒、電車の動画を6秒と2秒に分けて並べた編集画面](docs/editor.png)

上の例は写真3秒と動画8秒で、合計11秒。場面2の開始を1秒、場面3の終了を7.5秒にすると、9.5秒に縮まります。

## 手元で試す

[素材の読み込みテスト](https://github.com/nomuman/moment-draft/blob/feat/service-ready/experiments/intake.html)だけなら、HTMLをダウンロードしてブラウザで開けます。

編集には Python 3.11 と FFmpeg（libx264、AAC、`-movie_timescale` 対応、7.1で確認済み）を使います。素材を保存した後も10 GiB以上の空きを確保してください。

```sh
git clone --single-branch --branch feat/service-ready https://github.com/nomuman/moment-draft.git
cd moment-draft
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 -m moment_draft
```

1. [編集画面](http://127.0.0.1:8770)で写真と動画を合わせて100点まで選びます。選択だけでは送信されません。
2. 保存期限を確認して「送信して初案を作る」を押すと、起動したサービスにファイル名と原本が届きます。最初は位置情報や人の顔が入っていない素材で試してください。
3. 動画の開始・終了を変えたら、場面ごとに「範囲を保存」を押します。「この内容で動画を作る」で編集を反映し、「MP4を保存」でダウンロードします。

送信が途切れたら、同じ原本を選んでもう一度送信します。確認済みの部分に続けて送れます。作成後は同じブラウザの「作品一覧」から開けます。

保存期限は既定で作成から7日間です。編集しても延びません。Cookieを消すと作品を開けなくなります。[保存先と再開手順](https://github.com/nomuman/moment-draft/blob/feat/service-ready/README.md#保存と再開)も確認してください。

## 実装を読む

[製品方針](PRODUCT.md)に試用時の制限と検証目標をまとめました。試用版の[場面選びの処理](https://github.com/nomuman/moment-draft/blob/feat/service-ready/moment_draft/timeline.py)、[書き出しの処理](https://github.com/nomuman/moment-draft/blob/feat/service-ready/moment_draft/media.py)、[検証記録](https://github.com/nomuman/moment-draft/blob/feat/service-ready/docs/release-readiness.md)を直接読めます。

<details>
<summary>変更を実装順に追う</summary>

| 段階 | 確認する点 |
| --- | --- |
| [素材の読み込み #1](https://github.com/nomuman/moment-draft/pull/1) | ブラウザが写真や動画をどう読み込むか |
| [編集と書き出し #2](https://github.com/nomuman/moment-draft/pull/2) | 場面の選び直しがMP4にどう反映されるか |
| [保存と再開 #9](https://github.com/nomuman/moment-draft/pull/9) | 編集を中断した後、何を復元するか |
| [場面候補と音楽 #13](https://github.com/nomuman/moment-draft/pull/13) | 初案をどう組み立て、映像と音を合わせるか |
| [限定試用の準備 #14](https://github.com/nomuman/moment-draft/pull/14) | 保存期限、試用範囲、コンテナでの動作をどう確かめるか |

[送信時のサイズ制限](https://github.com/nomuman/moment-draft/issues/15)、[音声の長さ](https://github.com/nomuman/moment-draft/issues/16)、[終了時の処理](https://github.com/nomuman/moment-draft/issues/17)は個別のIssueに記録しています。

</details>

## ライセンスと素材

コードは [Apache License 2.0](LICENSE) です。音楽や映像にはそれぞれの利用条件があります。画面例には[表紙用に生成した港の画像](https://github.com/nomuman/moment-draft/blob/feat/service-ready/moment_draft/static/ferry.webp)と[電車のサンプル動画](https://github.com/nomuman/lut_transformer/blob/main/example/assets/videos/sample.mp4)を使いました。

動作報告には架空のファイル名と再現用の素材を使い、元の写真や位置情報を公開しないでください。
