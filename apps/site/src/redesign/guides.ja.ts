import type { Guide } from './content';
import { BRAND_LOGO_URL, BRAND_FAVICON_URL } from './brand';
import personUrl from './logo-person.ja.svg';

/** Japanese translation of GUIDES (curated approved public copy). */
export const GUIDES_JA: Record<string, Guide> = {
  "questions": {
    "category": "AI時代の「問いの力」",
    "eyebrow": "From answers to better questions",
    "title": "AIが答える時代、何を問うかは私の役目です。",
    "description": "問いをたくさん立てるだけでは十分ではありません。目的を定め、根拠を確かめ、別の視点を比べる問いを練習してみましょう。",
    "body": `<h2>問いを立てる力が大切な理由</h2><p>AIを活用するときに必要なのは、望む文言を入力する技術だけではありません。何を解決したいのかを定め、回答の根拠と限界を見極め、その結果を自分の状況に当てはめるかどうかを判断するプロセスが必要です。OECDのAIリテラシー・フレームワークも、AIの結果を批判的に評価し、責任を持って使う力を重視しています。</p><h2>答えをつくる力が広く行き渡るほど、何を問うかが競争力になります。</h2><p>AIが膨大な情報をもとに回答のたたき台や選択肢をすばやく提案する環境では、知識を持ち、正解を再現する力だけで違いを生み出すことは難しくなります。EasyMindMapは、自分が解くべき課題を見つけ、視点を広げ、次の問いをつくる活動に注目しています。</p><h2>AIの最初の答えが、自分の考えの終わりにならないように。</h2><p>問いを変えなければ、AIが示した答えの枠に考えがとどまってしまうかもしれません。なぜそうなのか、出典はどこか、反対の事例はないか、条件が変わったらどうなるかを、もう一度問いかけてみてください。マインドマップは、そうした問いをひと目で見渡せるように広げ、つなげるためのワークスペースです。</p><div class="callout">問いは自分で、答えはAIと、判断はまた自分で。AIを活用しながらも、課題の方向性と最終的な判断の主導権は手放さないという意味です。専門知識と経験は、よい問いと回答の検証の土台になります。</div><h2>マインドマップは、問いを外に書き出すためのワークスペースです。</h2><p>一つの漠然とした疑問から出発して、目的・根拠・代替案へと枝を分けてみましょう。目の前に広げた問いを見ながら、重複をまとめ、抜けている条件を探し、最初に確かめるべき問いを選べます。マインドマップはその活動を支える道具であって、思考を肩代わりして正解を出す機械ではありません。</p><h2>同じテーマを、一段階具体的な問いに</h2><pre>最初の問い\n「私たちのチームもAIを使うべきだろうか？」\n\n立て直した問い\n「繰り返し行う議事録の整理にAIを使う場合、\n情報の抜け漏れ・個人情報・修正にかかる時間をどう確認し、\nどんな基準で導入するかどうかを判断すべきだろうか？」</pre><h2>問いを発展させる4つのステップ</h2><ol><li><strong>まずは自分の問いから：</strong>AIの回答を見る前に、自分が知りたいことを書き出します。</li><li><strong>視点を広げる：</strong>なぜ必要なのか、どんな根拠があるのか、反対の事例はないかを枝に分けます。</li><li><strong>回答を見直す：</strong>AIの回答の中で事実と推測を区別し、出典と抜けている条件を確かめます。</li><li><strong>次の問いをつくる：</strong>見直した後も残る疑問を記録し、最初の問いをより具体的に直します。</li></ol><div class="callout">ツールを開いたり、きれいなマップをつくったりするだけで、問いを立てる力が自動的に向上するわけではありません。自分で問い、根拠を確かめ、もう一度直していく練習こそが大切です。</div><h2>研究が示していること、まだ示せていないこと</h2><p>2025年に発表された、概念図を用いた協働での問題づくりに関する研究では、特定の学習環境において、問いの関連性と深さに肯定的な結果が報告されました。ただし、概念図（concept map）と放射状のマインドマップは同じ道具ではなく、授業設計の効果をEasyMindMapというソフトウェアそのものの効果に置き換えて語ることはできません。</p><p>そのため、「EasyMindMapが問いを立てる力の向上を実証した」ではなく、「問いを広げ、つなげ、磨き上げる練習を支援する」と説明しています。実際に力が向上するかどうかは、別途ユーザー研究で検証する必要があります。</p><button class="btn" data-try="questions" type="button">自分の問いをマップに広げてみる ↗</button><h2>さらに読む</h2><ul><li><a class="textlink" href="https://www.oecd.org/en/publications/empowering-learners-for-the-age-of-ai_65cd27d4-en.html" target="_blank" rel="noopener noreferrer">OECD · Empowering Learners for the Age of AI (2026)</a></li><li><a class="textlink" href="https://link.springer.com/article/10.1007/s11423-025-10469-y" target="_blank" rel="noopener noreferrer">概念図を用いた協働での問題づくりに関する研究（2025）</a></li><li><a class="textlink" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11639541/" target="_blank" rel="noopener noreferrer">看護学生のマインドマップ研究：批判的思考スコアの有意な差は確認されず</a></li></ul><p class="source-line">参考資料は上のリンクから確認できます。一般的な教育研究と、この製品の検証結果は区別して捉える必要があります。</p>`
  },
  "mindmap": {
    "category": "はじめての方へ",
    "eyebrow": "A map for your thoughts",
    "title": "マインドマップは絵のうまさではなく、考えのつながりを見る方法です。",
    "description": "一つのテーマを中心に置き、関連する考えを枝でつなげます。複雑な情報を別の角度から見つめるための道具です。",
    "body": `<h2>文章は書けるのに、なぜマップが必要なのでしょうか？</h2><p>長い文章は、文脈を追って読むのに向いています。一方で、複数のテーマを同時に比べたり、大きなテーマと細かな内容を行き来したりするには、構造を別に見るほうが楽な場合があります。マインドマップは、その構造を視覚的に広げて見せてくれます。</p><h2>こんなときに使ってみてください。</h2><ul><li><strong>会議：</strong>議題、議論、決定、次のアクションを分けたいとき。</li><li><strong>学習：</strong>新しい概念と、すでに知っている内容をつなげてみたいとき。</li><li><strong>計画：</strong>いくつもの準備事項のうち、何が抜けているかを確かめたいとき。</li></ul><h2>最初は3つの枝で十分です。</h2><ol><li>中心テーマを一文で書きます。</li><li>関連する大きなテーマを2〜4個に分けます。</li><li>各テーマの下に、具体的な内容や問いを付け加えます。</li><li>最後に、次にやることを一つ選びます。</li></ol><div class="callout">マインドマップがあらゆる文書より優れているわけではありません。短いメモ、長い論証、正確な数値計算には、リスト・段落・表のほうが合う場合もあります。必要なときに構造を見るための道具として使ってください。</div><h2>たくさん描くことより、書き直すことが大切です。</h2><p>色や枝を増やすこと自体が目的ではありません。「何を理解した？」「何を見落とした？」「次に何をする？」という問いに答えられるかを確かめてみてください。</p>`
  },
  "markdown": {
    "category": "はじめての方へ",
    "eyebrow": "A little structure goes a long way",
    "title": "Markdownは、3つの記号から始めましょう。",
    "description": "文章の見た目よりも、見出しやリストの構造をシンプルなテキストで表す書き方です。ファイルの拡張子には通常.mdを使います。",
    "body": `<h2>これだけ知っていれば、構造を理解できます。</h2><pre># 週末旅行\n## 持っていくもの\n- 充電器\n- 歩きやすい靴\n## 行きたい場所\n- 海沿いの温泉街\n- 山のハイキングコース</pre><ul><li><strong>#</strong> の後ろの文字は、文書の大見出しです。</li><li><strong>##</strong> の後ろの文字は、その一段下の見出しです。</li><li><strong>-</strong> の後ろの文字は、リストの一項目です。</li></ul><p>記号と内容の間には、半角スペースを一つ入れてください。この構造をマップとして読むと、大見出しは中心テーマ、小見出しは大きな枝、リストはその下の枝になります。</p><h2>HWP・Word・HTMLと何が違うのですか？</h2><p><strong>HWP・Word</strong>は、ページレイアウトや細かな書式の編集に優れています。<strong>HTML</strong>は、Webページの構造を表します。<strong>Markdown</strong>は、比較的シンプルな記法で、テキストの見出しやリストなどを表します。用途が異なるため、どれか一つがほかの文書をすべて置き換えるわけではありません。</p><h2>AIと一緒に使うときも、構造が大切です。</h2><p>見出しとリストがはっきりしていると、人とAIが文書の区切りを把握する助けになることがあります。ただし、Markdownだからといって、回答の正確さやコスト削減が保証されるわけではありません。元の内容とAIの結果を確かめるプロセスが必要です。</p><h2>Markdownをすべて覚える必要がありますか？</h2><p>いいえ。必要な記号から一つずつ覚えていきましょう。表、チェックリスト、コードなどの書き方は、必要になったときに学べば十分です。ホームページのかんたん体験は、左のアウトラインでノードを追加・編集・削除すると、右のマップにすぐ反映される仕組みです。実際のアプリのMarkdown取り込みや、すべての編集機能は別途提供しています。</p>`
  },
  "why": {
    "category": "製品について",
    "eyebrow": "Write. Connect. Continue.",
    "title": "文書と思考マップのあいだで、考えが途切れないように。",
    "description": "EasyMindMapは、文章とマップを行き来しながら整理し、AIとつなげて内容を発展させていく流れを目指しています。",
    "body": `<h2>1. いつもの文書から始めます。</h2><p>Markdown文書を取り込んで、見出しやリストを枝として見ることができます。現在のホームページでは、表・コード・チェックリストにも対応していると案内しています。反対に、マップを文章として書き出し、再び文書として活用する流れも提供しています。</p><h2>2. AIに一から説明し直さなくてすむように。</h2><p>現在のホームページでは、Claudeコネクタ（MCP）を通じて、会話の中でマップをつくり、マイマップにあるマップを読み込み、特定のノードに枝を書き足す流れを案内しています。別途コネクタの設定と、適切なアクセス権限が必要です。ホームページのアウトラインの例を編集するだけで、AIとつながるわけではありません。</p><h2>3. 目的に合わせて、見せ方を変えます。</h2><p>製品では、マインドマップ・アウトライン・カンバンの形式を案内しています。大きな関係を見渡すときと細かな文章を読むときで、状況に合った表現を選べます。このホームページのかんたん体験は、製品のエディター全体を再現するものではありません。</p><h2>4. 整理した結果を共有し、残します。</h2><p>現在のホームページでは、公開リンクでのパブリッシングと、オフラインのブラウザで開けるHTML書き出しを案内しています。公開リンクをつくる前に、個人情報と公開範囲を確認してください。</p><div class="callout">mmd（Mindmap Markdown）は、EasyMindMapが提案するテキストベースの表現仕様です。すでにすべてのマインドマップ製品が採用している業界標準という意味ではありません。</div><h2>まずは、小さな体験から。</h2><p>はじめての方は、専門用語をすべて理解する必要はありません。アウトラインのノードがマップにどうつながるかを確かめて、必要だと感じた機能から知っていきましょう。</p><p><a class="textlink" href="https://www.easymindmap.org/function" target="_blank" rel="noopener noreferrer">現在の公式ホームページで機能紹介を見る ↗</a></p><p class="source-line">機能説明の根拠：調査時点のwww.easymindmap.orgおよびapps/site/README.md。 </p>`
  },
  "meeting": {
    "category": "活用ストーリー",
    "eyebrow": "For work / Example",
    "title": "会議が終わったら、次のアクションが見えるように。",
    "description": "以下は活用方法を説明するための例です。実際のユーザーの声や成果の統計ではありません。",
    "body": `<h2>すべての発言を同じリストに積み上げないでください。</h2><p>会議のメモには、問い、意見、決定が混ざりがちです。まずは「話し合うこと」「決めること」「記録すること」で大きな枝を分けてみましょう。</p><pre># 来週のチーム会議\n## 話し合うこと\n- 新しいホームページの方向性\n- ユーザーからのフィードバック\n## 決めること\n- 最初に取り組むこと\n- 担当者を決める\n## 記録すること\n- 決まった内容\n- 次回の会議日程</pre><h2>会議の終わりに、3つだけ確認しましょう。</h2><ol><li>確定した内容と、まだ議論中の内容が分かれていますか？</li><li>次のアクションに担当者と期限がありますか？</li><li>参加していない人にも伝わる文脈が残っていますか？</li></ol><div class="callout">マインドマップが担当者を自動で割り当てたり、仕事を実行したりするわけではありません。最後の確認と実行は、人が判断する必要があります。</div><button class="btn" data-try="meeting" type="button">この例で試す ↗</button>`
  },
  "study": {
    "category": "活用ストーリー",
    "eyebrow": "For learning / Example",
    "title": "読んだ内容を書き写すより、自分の問いをつなげてみましょう。",
    "description": "以下は読書ノートを整理する例です。学習効果や記憶力の向上を保証するものではありません。",
    "body": `<h2>一冊すべてを詰め込もうとしなくても大丈夫です。</h2><p>今日読んだ部分から、重要な概念、私の問い、実践することを一つずつ選んでみましょう。著者の主張と自分の意見を分けておくと、読み返すときに文脈を確かめやすくなります。</p><pre># 今日読んだ本\n## 重要な概念\n- 著者の主張\n- 覚えておきたい事例\n## 私の問い\n- なぜそうなのだろう？\n- 別の視点は？\n## 実践すること\n- 今日の小さな一歩\n- 読み返したい部分</pre><h2>マップを閉じて、説明してみましょう。</h2><p>ほかの人にこの概念をどう説明するか考えてみてください。つまずいたところは問いの枝に残しておけば、次に読むときの出発点にできます。引用には、書名とページ数もあわせて記録しておくとよいでしょう。</p><div class="callout">ノートを公開するときは、著作権と引用の範囲を確認してください。本の内容をまるごと書き写して共有するのは避けましょう。</div><button class="btn" data-try="study" type="button">この例で試す ↗</button>`
  },
  "travel": {
    "category": "活用ストーリー",
    "eyebrow": "For everyday / Example",
    "title": "今週末は、小さな計画一つから始めましょう。",
    "description": "場所、持ち物、やりたいことに分けてみると、計画を別の角度から見つめることができます。",
    "body": `<h2>マップの真ん中に「週末旅行」と書いてみましょう。</h2><p>最初からスケジュールを完成させようとしないでください。持っていくもの、やりたいこと、行きたい場所に考えを分けてから、必要なところから具体的にしていきましょう。</p><pre># 週末旅行\n## 持っていくもの\n- 充電器\n- 歩きやすい靴\n## やりたいこと\n- 海辺の散歩\n- 地元のグルメ巡り\n## 行きたい場所\n- 海沿いの温泉街\n- 山のハイキングコース</pre><h2>次に、実際の条件を確かめましょう。</h2><p>マップを見て優先順位を決めたら、予算、移動時間、予約できるかどうかを別に確認してください。この例は、旅行先の情報検索やリアルタイム予約の機能を提供するものではありません。</p><button class="btn" data-try="travel" type="button">この例で試す ↗</button>`
  },
  "brand": {
    "category": "ブランドストーリー",
    "eyebrow": "Write for AI. Think for yourself.",
    "title": "ロゴに込めた想い",
    "description": "AIが読みやすい文章、人が育てていく問い。EasyMindMapのロゴの意味と、デジタル基準色をご紹介します。",
    "body": `<figure class="brand-story-visual"><img src="${BRAND_LOGO_URL}" width="670" height="410" alt="EasyMindMap公式ロゴ。循環する矢印の中にあるMark DownとAI-ready、人の頭の形をした中心の円から広がる4本の枝。" decoding="async"><figcaption>AIが読みやすい文章、人が育てていく問い。</figcaption></figure><h2>記録は問いになり、問いは次の考えへと育ちます。</h2><p>EasyMindMapのロゴには、文章を記録し、問いを広げ、また考えを直していく循環を込めました。AIが読む文書の構造と、人が見つめる考えのつながりを、一つの流れとして結びます。</p><h2>内側のMarkdown：AIと共有しやすい構造</h2><p>循環する矢印の中のMark Downは、Markdownを意味します。見出し、リスト、表といった構造を比較的シンプルなテキストで表し、人とAIが文書の区切りと文脈を把握する助けになります。小さなAI-readyの文字は、この構造的な読みやすさを表しています。</p><div class="callout"><strong>AI-readyは、認証や正確さの保証ではありません。</strong>Markdownだからといって、すべてのAIが内容を正確に理解したり、正しい答えを出したりするわけではありません。問いの目的と条件をはっきりさせ、回答の根拠と誤りを確かめる必要があります。</div><h2>中央の円：問いを立てる人の頭</h2><p>中央の円は人の頭です。左半分は茶色の髪、右半分は顔を表しています。解決したい問いを抱いた人が、考えの中心にいるという意味です。AIはたたき台や選択肢を提案できますが、何を問い、どの答えを受け入れるかは人が判断します。</p><h2>ロゴを立ててみると：文章から広がる人</h2><figure class="brand-story-visual brand-story-person"><img src="${personUrl}" width="580" height="720" alt="ロゴを時計回りに90度回転させた図。中央の円は頭、外側の2本の枝は両腕、内側の2本の枝は両脚になります。" decoding="async" loading="lazy"><figcaption>時計回りに90度回転させたロゴ：頭、両腕、両脚</figcaption></figure><p>ロゴを時計回りに90度回すと、中央の円は頭、外側の2本の枝は両腕、内側の2本の枝は両脚になります。Markdownの文章（md）が、人に見やすいマップとして広がるという意味、つまりEasyMindMapが文章を<strong>人にやさしいマップ</strong>として見せるという意味を込めました。横向きではふつうのマインドマップ、立てて見ると人が現れる隠し絵です。</p><h2>4つの円：問いを育てる4つの動き</h2><p>中央から広がる枝は、Mindmapを意味します。考えを目の前に置き、つながりや抜けている条件を見つめながら問いを磨いていくワークスペースです。4つの円は、ロゴの上から下へ、次のプロセスを表しています。両腕（発見と実践）で手を伸ばして探し、動き、両脚（探究と視点の転換）で根拠と別の視点の上に立ちます。</p><ol class="brand-steps"><li><strong>発見 · 琥珀色（腕）</strong><span>何が気になる？　漠然とした考えから、私の問いを見つけます。</span></li><li><strong>探究 · 青（脚）</strong><span>根拠は何だろう？　事実と推測を区別して確かめます。</span></li><li><strong>視点の転換 · 紫（脚）</strong><span>違う見方をしたら？　反対の事例や見落とした可能性を比べます。</span></li><li><strong>実践 · オリーブ（腕）</strong><span>まず何からやってみる？　次のアクションを選び、結果をまた記録します。</span></li></ol><p>マインドマップを描くだけで、問いを立てる力が自動的に向上するわけではありません。自分で問い、根拠を見直し、問いを直していく練習を支援するという意味です。</p><h2>循環する矢印と連結線：一度の答えで止まらないように</h2><p>深い森の色の矢印と連結線は、異なる色を一つに束ねます。連結線は概念と経験、条件をつなぎ、循環する矢印は、実践した結果をまた記録し、記録から新しい問いを見つける継続的な探究を表しています。</p><h2>ブランドカラー定義表</h2><p>ロゴの代表色を、デジタル制作の基準色としてまとめました。色の名前と意味はEasyMindMapが選んだブランドの言葉であり、普遍的な心理効果を主張するものではありません。</p><div class="brand-palette-scroll" role="region" aria-label="ブランドカラー定義表。横にスクロールできます" tabindex="0"><table class="brand-palette"><caption>EasyMindMap デジタル基準色 · HEX / RGB (sRGB)</caption><thead><tr><th scope="col">適用要素</th><th scope="col">色名</th><th scope="col">HEX</th><th scope="col">RGB</th><th scope="col">込めた意味</th></tr></thead><tbody><tr><th scope="row">文字</th><td><span class="brand-swatch" style="background:#1F292E" aria-hidden="true"></span>記録のチャコール</td><td><code>#1F292E</code></td><td>31, 41, 46</td><td>考えを文章として残す出発点</td></tr><tr><th scope="row">循環する矢印・連結線・頭の輪郭</th><td><span class="brand-swatch" style="background:#235A48" aria-hidden="true"></span>継続の森</td><td><code>#235A48</code></td><td>35, 90, 72</td><td>記録と問い、考えと文脈を再びつなぐ流れ</td></tr><tr><th scope="row">頭の左半分（髪）</th><td><span class="brand-swatch" style="background:#5A3825" aria-hidden="true"></span>人の茶色</td><td><code>#5A3825</code></td><td>90, 56, 37</td><td>問いを抱く人</td></tr><tr><th scope="row">頭の右半分（顔）</th><td><span class="brand-swatch" style="background:#F0C49C" aria-hidden="true"></span>顔のアプリコット</td><td><code>#F0C49C</code></td><td>240, 196, 156</td><td>考えの中心に立つ人</td></tr><tr><th scope="row">上から1つ目の円（腕）</th><td><span class="brand-swatch" style="background:#DA8740" aria-hidden="true"></span>発見の琥珀色</td><td><code>#DA8740</code></td><td>218, 135, 64</td><td>何が気になるのかを見つける</td></tr><tr><th scope="row">上から2つ目の円（脚）</th><td><span class="brand-swatch" style="background:#4481B7" aria-hidden="true"></span>探究の青</td><td><code>#4481B7</code></td><td>68, 129, 183</td><td>根拠を探して確かめる</td></tr><tr><th scope="row">上から3つ目の円（脚）</th><td><span class="brand-swatch" style="background:#8F6AA3" aria-hidden="true"></span>視点の紫</td><td><code>#8F6AA3</code></td><td>143, 106, 163</td><td>別の視点と可能性を比べる</td></tr><tr><th scope="row">上から4つ目の円（腕）</th><td><span class="brand-swatch" style="background:#8CA357" aria-hidden="true"></span>実践のオリーブ</td><td><code>#8CA357</code></td><td>140, 163, 87</td><td>次のアクションを選び、また振り返る</td></tr></tbody></table></div><p class="source-line">HEXとRGBは画面用の基準です。正式なロゴの循環する矢印と文字はラスター画像のため、なめらかな輪郭と微細な中間調が含まれます。簡略版シンボルは、拡大しても鮮明なSVGベクターで制作しています。印刷用のCMYKは、用紙や出力プロファイルに応じて別途変換・確認する必要があります。</p><h2>サイズに合わせて、同じアイデンティティで</h2><div class="brand-icon-example"><img src="${BRAND_FAVICON_URL}" width="72" height="72" alt="簡略版シンボル：森の色の円形と内側へ伸びる横線、人の頭の形をした円"><p>正式なロゴでは、MarkdownとAI-readyの文字、人の形をした4本の枝を一緒に使います。ファビコンのような小さなスペースでは、文字と枝を省き、円形・横線・人の頭で同じアイデンティティを表します。</p></div><p>ロゴを引き伸ばしたり比率を変えたりせず、明るい背景と十分な余白を保ちます。ごく小さな場所では簡略版のアイコンを使い、複雑さを減らします。</p>`
  },
  "publishing": {
    "category": "運営の構想",
    "eyebrow": "Content without the complexity",
    "title": "書くのは手軽に、公開は確認してから。",
    "description": "以下の内容は運営設計の提案です。この試作版には、実際の記事保存、ログイン、掲示板、自動公開の機能は実装されていません。",
    "body": `<h2>マイマップにあるhomepageマップを、コンテンツの原本に。</h2><p>既存の「easymindmap homepage」マップのMarkdown・Mindmap・EasyMindmapの枝を、教育コンテンツの骨組みとして使います。トップページには編集した短い要約を、下位の詳細ページには十分な説明を載せる方式です。</p><h2>マップ全体をトップページにそのまま載せない理由。</h2><p>マインドマップに慣れていない訪問者にとって、大きなマップと長い記事一覧は、また別の学習課題になりかねません。ホームページそのものがマップの使い方を求めないよう、基本の画面は読みやすいWebコンテンツとして提供します。マップ表示は、希望する方向けに補助リンクでつなげます。</p><h2>推奨する公開フロー</h2><ol><li>別に指定したホームページ用のマップで下書きを編集します。</li><li>AIが公開対象のノードだけを抽出し、文言・リンク・個人情報を確認します。</li><li>プレビューで内容とデザインを確認します。</li><li>承認したスナップショットだけをバージョンとして残し、デプロイします。</li></ol><div class="callout">マイマップ全体を公開APIで開放したり、個人アカウントのトークンをブラウザに入れたりはしません。認証されたサーバー側またはビルド段階で、許可されたノードだけを抽出し、失敗した場合は最後に承認された版を維持するように設計します。</div><h2>投稿の作成とホームページの修正は分けます。</h2><p>お知らせ・活用のヒントのように運営者だけが書く領域であれば、シンプルな投稿画面を付ける方法をまず検討します。訪問者の会員登録・コメント・添付・検索まで含む公開掲示板は、別の機能です。スパム対策、権限、ファイル検査、バックアップ、削除ポリシーを設計してからつなげる必要があります。</p><p>運営者には「新しい投稿を書く → プレビュー → 公開」だけを見せ、コード・テーマ・デプロイ設定は表示しない構成をおすすめします。</p>`
  },
  "solo": {
    "category": "製品",
    "eyebrow": "File-based Personal Edition",
    "title": "EasyMindMap Solo",
    "description": "ログインもサーバーも不要で、自分のPCで使える個人向けマップエディタ。Chrome・Whale拡張機能とGoogleドライブ版を提供します。",
    "body": "<h2>ファイルで保管する、自分だけの思考マップ</h2><p>アカウントやサーバーなしでブラウザからすぐにマップを作り、選んだファイルに保存します。Googleドライブ版はマップを自分のドライブに保存します。</p><h2>提供形態</h2><ul><li><strong>Chrome拡張機能</strong>：Chrome ウェブストアからインストールします。</li><li><strong>Naver Whale拡張機能</strong>：Whaleストアからインストールします。</li><li><strong>Googleドライブ版</strong>：Google Workspace Marketplaceからインストールするか、solo.easymindmap.orgで直接開きます。</li></ul><h2>主な特長</h2><ul><li><strong>ファイル保存：</strong>マップと添付を1つの .emm.html ファイルに保存します。ファイルはブラウザで開けます。</li><li><strong>端末内の復元用コピー：</strong>編集中の異常終了に備え、このブラウザ（IndexedDB）に復元用コピーを保管します。マップをファイルに保存すると削除されます。</li><li><strong>ドライブ権限を最小限に：</strong>このアプリが作成または開いたファイルだけを扱う drive.file 権限のみを要求します。</li><li><strong>外部への送信なし：</strong>拡張機能はマップの内容や個人情報をサーバーに送信しません。</li></ul><div class=\"callout\">リアルタイム共同編集は提供していません。同じファイルを複数人が同時に編集すると、後から保存した内容が先の内容を上書きすることがあります。</div><h2>こんな方に</h2><ul><li>サーバーやアカウントなしで個人用のマップを作りたい方</li><li>Googleドライブでファイルを管理している方</li><li>マップをファイルとして保管し、ブラウザで開きたい方</li></ul><h2>はじめる</h2><p><a class=\"textlink\" href=\"https://chromewebstore.google.com/detail/easymindmap-solo/fidcbfclmckflmcmcepfnmgjinbbnhhg\" target=\"_blank\" rel=\"noopener noreferrer\">Chrome ウェブストアでインストール ↗</a></p><p><a class=\"textlink\" href=\"https://store.whale.naver.com/detail/onkphoeilldcihobbnapplbdeoamoada\" target=\"_blank\" rel=\"noopener noreferrer\">Naver Whaleストアでインストール ↗</a></p><p><a class=\"textlink\" href=\"https://workspace.google.com/marketplace/app/easymindmap_solo_for_google_drive/404304472772\" target=\"_blank\" rel=\"noopener noreferrer\">Google Workspace Marketplaceでインストール ↗</a></p><p><a class=\"textlink\" href=\"https://solo.easymindmap.org\" target=\"_blank\" rel=\"noopener noreferrer\">Googleドライブ版をすぐに開く（solo.easymindmap.org） ↗</a></p><p class=\"source-line\">Marketplaceからインストールすると、Googleドライブの .emm.html ファイルを右クリック › アプリで開く から直接開けます。<a class=\"textlink\" href=\"/solo/privacy\">プライバシーポリシー</a> · <a class=\"textlink\" href=\"/solo/terms\">利用規約</a>（韓国語）</p>"
  },
  "server": {
    "category": "製品",
    "eyebrow": "Self-hosted Knowledge System",
    "title": "EasyMindMap Server",
    "description": "自分のサーバーに設置して、多くのマップや大きな添付を保管するセルフホスト版です。現在準備中です。",
    "body": "<h2>自分のサーバーで運用するナレッジ保管庫（準備中）</h2><p>Serverは、マップと添付を外部クラウドではなく自分のPC・NAS・サーバーに保管したい方向けのDockerベースのセルフホスト版として準備しています。</p><div class=\"callout\">公開されているインストール用イメージやインストーラーはまだありません。現時点ではインストールして使うことはできず、公開時期も未定です。</div><h2>目指している方向</h2><ul><li>データベースで多くのマップと大きな添付を管理</li><li>データを自分のサーバーだけに保管するセルフホスト</li><li>Dockerで設置する構成</li></ul><h2>今すぐ使える製品</h2><ul><li>サーバーなしで使うなら<a class=\"textlink\" href=\"/products/solo\">Solo</a></li><li>インストールなしでウェブで使うなら<a class=\"textlink\" href=\"/products/cloud\">Cloud</a></li></ul><p><a class=\"textlink\" href=\"https://github.com/okpojung/easymindmap\" target=\"_blank\" rel=\"noopener noreferrer\">GitHubリポジトリを見る ↗</a></p><p class=\"source-line\">公開されたら、このページでインストール方法をご案内します。</p>"
  },
  "cloud": {
    "category": "製品",
    "eyebrow": "Hosted Cloud Service",
    "title": "EasyMindMap Cloud",
    "description": "インストール不要で、ウェブブラウザからすぐに使えるホスティングサービスです。",
    "body": "<h2>インストール不要、ウェブですぐに</h2><p>ブラウザで web.easymindmap.org にアクセスしてマップを作成し、サーバーに保存します。アプリのログイン画面の「Guestで体験する」から、登録なしで先に試せます。</p><h2>主な特長</h2><ul><li><strong>ウェブですぐに利用：</strong>別途インストールせず、ブラウザでアクセスします。</li><li><strong>サーバーに保存：</strong>アカウントでログインすると、マップがサーバーに保存され、別の端末のブラウザからも開けます。</li><li><strong>共有とエクスポート：</strong>公開リンクで共有したり、HTMLファイルとして書き出せます。</li><li><strong>Claude連携：</strong>コネクタ（MCP）を設定すると、会話からマップを作成・参照できます。</li></ul><div class=\"callout\">インターネット接続が必要です。マップはサービスのサーバーに保存されるため、公開リンクを作る前に公開範囲と個人情報を確認してください。</div><h2>こんな方に</h2><ul><li>インストールなしですぐに始めたい方</li><li>複数の端末で同じマップを開きたい方</li><li>マップをリンクで共有したい方</li></ul><h2>はじめる</h2><p><a class=\"textlink\" href=\"https://web.easymindmap.org/\" target=\"_blank\" rel=\"noopener noreferrer\">EasyMindMap Cloud をはじめる ↗</a></p>"
  },
  "plugins": {
    "category": "製品",
    "eyebrow": "External Tool Integration",
    "title": "Plug-ins",
    "description": "Obsidianプラグインを公開しました。Redmineプラグインは開発中です。",
    "body": "<h2>使い慣れたツールの中で、マップとして見る</h2><p>Obsidianでは、開いているMarkdownノートを横にマインドマップとして表示し、編集できます。</p><h2>Obsidianプラグイン</h2><p>ノートファイル1つだけが唯一の原本です。見出しとリストがノードになり、マップで行った編集は同じノートに最小限のテキスト変更として書き戻されます。別のマップファイルやサーバーにはコピーしません。</p><ul><li><strong>インストール：</strong>下のObsidianコミュニティページの「Add to Obsidian」からインストールします。</li><li><strong>開き方：</strong>ノート本文にフォーカスを置き、Ctrl+Pのコマンドパレットで「EasyMindMap」を検索し、現在のノートを横にマインドマップで開くコマンドを選びます。</li><li><strong>編集：</strong>ノード名の変更、子・兄弟ノードの追加、削除、並べ替え、ドラッグ移動、折りたたみ・展開に対応しています。</li></ul><div class=\"callout\">ノードを削除すると、配下の内容も一緒に消えることがあります。大切なノートは、まずコピーで試してください。</div><h2>Redmineプラグイン（開発中）</h2><p>Redmineのスケジュールやチケットを EasyMindMap の画面で扱うプラグインを開発しています。インストール用ファイルはまだ公開されていません。</p><h2>はじめる</h2><p><a class=\"textlink\" href=\"https://community.obsidian.md/plugins/easymindmap\" target=\"_blank\" rel=\"noopener noreferrer\">Obsidianコミュニティで見る ↗</a></p><p><a class=\"textlink\" href=\"https://github.com/okpojung/easymindmap-obsidian\" target=\"_blank\" rel=\"noopener noreferrer\">Obsidianプラグイン（GitHub） ↗</a></p>"
  }
};

