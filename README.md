# moment-draft

旅行の写真と短い動画から、約1分の映像を作るブラウザ編集ツールの試作です。

たとえば、旅先で撮った集合写真は残して、同じ場所を映した3本の動画は1本に絞りたい。最初の案を見てから、使う場面とその前後の長さを選び直せるようにするのが目標です。

この段階では、ブラウザで写真や動画を開き、向きや音を確かめて静止画を切り出せます。動画の編集とMP4の保存は[次の段階](https://github.com/nomuman/moment-draft/pull/2)で加えています。

## ブラウザで読み込みを試す

[読み込みテスト](experiments/intake.html)を直接開くか、次のコマンドで起動して [ローカルの検証画面](http://127.0.0.1:4173/intake.html) を開いてください。

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory experiments
```

1. 写真や動画を合わせて100点以内で選び、向き、色、動画の音を原本と比べます。
2. 写真や、動画を止めた位置から確認用のJPEGを切り出せます。
3. 「検証結果を保存」で、寸法や読み込み時間を記録したJSONをダウンロードします。

検証結果には元のファイル名が入ります。公開せず手元で確認してください。[検証記録](docs/validation.md)には試した形式と点数を記載しています。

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
