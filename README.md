# moment-draft

旅行の写真と短い動画から、最長60秒の初案を作るブラウザ編集ツールです。初案を見ながら残す場面を選び、元の音とBGMを重ねてMP4に書き出せます。

## 手元で試す

[試用版の起動手順](https://github.com/nomuman/moment-draft/blob/feat/service-ready/README.md#試用版を起動する)に沿って進めるには、先に試用版のブランチを取得します。Python 3.11とFFmpeg 7.1で動作を確認しています。素材の保存後も10 GiB以上の空きを確保してください。

```sh
git clone --single-branch --branch feat/service-ready https://github.com/nomuman/moment-draft.git
cd moment-draft
```

最初は位置情報や人の顔が入っていない素材を使ってください。選択時の確認はブラウザ内で行います。「送信して初案を作る」を押すと、起動したサービスに元のファイルが届きます。

## 編集の例

たとえば、旅先で撮った集合写真は残して、同じ場所を映した3本の動画は1本に絞りたい。最初の案を見てから、使う場面とその前後の長さを選び直せるようにするのが目標です。

## 実装を読む

`main` には[製品方針](PRODUCT.md)を置いています。開発中のコードは次の順に積み重ねたプルリクエストで読めます。各リンクはその段階で加えた変更を示します。

| 段階 | 確認する点 |
| --- | --- |
| [素材の読み込み #1](https://github.com/nomuman/moment-draft/pull/1) | ブラウザが写真や動画をどう読み込むか |
| [編集と書き出し #2](https://github.com/nomuman/moment-draft/pull/2) | 場面の選び直しがMP4にどう反映されるか |
| [保存と再開 #9](https://github.com/nomuman/moment-draft/pull/9) | 編集を中断した後、何を復元するか |
| [場面候補と音楽 #13](https://github.com/nomuman/moment-draft/pull/13) | 初案をどう組み立て、映像と音を合わせるか |
| [限定試用の準備 #14](https://github.com/nomuman/moment-draft/pull/14) | 保存期限、試用範囲、コンテナでの動作をどう確かめるか |

5本分のコードをまとめて見るには、[最後の試作ブランチ](https://github.com/nomuman/moment-draft/tree/feat/service-ready)を開いてください。`main` 単体に起動コマンドはありません。

## 試作で確かめたいこと

写真と動画を最大100点選び、1〜3分で初案を確認し、5分以内の手直しで残したい一本にできるかを測ります。いずれも検証目標です。横長の画面では、縦の写真に余白を付けて全体を収める想定です。

[アップロード時のサイズ制限](https://github.com/nomuman/moment-draft/issues/15)、[音声の長さ](https://github.com/nomuman/moment-draft/issues/16)、[中断と終了処理](https://github.com/nomuman/moment-draft/issues/17) など、実装上の課題は [Issues](https://github.com/nomuman/moment-draft/issues) で追えます。

## ライセンスと素材

コードは [Apache License 2.0](LICENSE) です。音楽や映像にはそれぞれの利用条件があります。動作報告には架空のファイル名と再現用の素材を使い、元の写真や位置情報を公開しないでください。
