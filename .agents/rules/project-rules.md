# プロジェクト開発ルール（.agents/rules/project-rules.md へ配置）

- 応答・実装計画・UIラベル・コードコメントはすべて日本語とする。
- モバイルファースト設計（基準幅 390px〜430px）。PC閲覧時は中央に最大幅 440px のスマホフレーム風レイアウトで表示する。
- タップ領域は最小 44x44px を確保し、片手親指で届く下部ナビゲーションとボトムシートを優先する。
- アニメーションは Framer Motion を使用し、60fps を保つため transform / opacity を中心に制御する。
- `window.alert` / `window.confirm` / `window.prompt` は使用せず、アプリ内トースト・確認モーダルで実装する。
- GitHub Pages へのデプロイを前提とし、ルーティングは状態ベースのタブ切替（または HashRouter）を使用してリロード時の 404 を防ぐ。
- 数値の丸め誤差やゼロ除算を防ぐため、集計ロジック（`src/utils/calcStats.ts`）と買い目展開ロジック（`src/utils/ticketExpander.ts`）は純粋関数として分離し、必ず Vitest のユニットテストを作成する。
