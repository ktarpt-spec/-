/**
 * 整痛院ふっか お客様満足度調査（改訂版）
 * Googleフォームの自動作成 ＋ 基準値（合格ライン／日本一基準）との自動照合
 *
 * ■ 使い方
 *   1. https://script.google.com/ を開き「新しいプロジェクト」を作成
 *   2. このファイルの中身をすべて貼り付けて保存
 *   3. 下の CONFIG（期限・院名など）を必要に応じて書き換える
 *   4. 関数「createSurvey」を選んで実行（初回のみGoogleの権限確認あり）
 *      → 新しいフォームと回答用スプレッドシートが作られ、URLがログに出ます
 *        （院ごとのURLは回答スプレッドシートの「配布用URL」シートにも残ります）
 *   5. フォームを開いて内容を確認し、右上の「公開」から院ごとのURLで配布
 *   6. 回答が集まったら関数「summarize」を実行
 *      → 回答スプレッドシートに「KPIサマリー」シートができ、
 *        各指標が「日本一基準／合格／未達」で判定されます
 *
 * ※ 既存のフォームは一切変更しません（新しいフォームを作ります）。
 */

// ===================== 設定 =====================
const CONFIG = {
  title: 'お客様満足度調査（2026年12月）',
  brand: '整痛院ふっか',
  deadline: '12月14日（月）',
  // 配布する院。院ごとに「院が選択済み」のURLを作ります（ログと「配布用URL」シートに出ます）。
  // 院が増えたらここに足す。空にすると「ご利用の院」の設問は作りません。
  clinics: ['銀座院', '福岡院'],
  signature: '総院長 松田圭太',
  // 配布した人数（LINEで送った人数など）。入れると回答率を自動で計算します。
  sent: 0,
  // 「痛みの改善に一番力になったセラピスト」の選択肢（名字の五十音順）。
  // スタッフが増減したらここを書き換える。空にすると自由記述になります。
  therapists: [
    '新井　貴大', '岩永　隆之輔', '遠藤　香', '大久保　義輝', '亀山　貴弘', '川田　大輔',
    '佐瀬　敢太', '高橋　翼', '田尻　智博', '天白　雅美', '内藤　隆之介', '錦織　裕真',
    '西山　緑', '譜久島　雄太', '町田　奈穂', '松田　圭太', '三村　果穂', '山本　真弓',
  ],
};
const NO_THERAPIST = '覚えていない・特にいない';

// ===================== 基準値 =====================
// pass = 合格ライン、top = 日本一基準（社内目標）。初回はベースライン取得とし、半年ごとに見直す。
const TARGETS = {
  nps:      { pass: 20, top: 40, unit: 'pt' },
  pgic:     { pass: 60, top: 80, unit: '%' },
  nrs30:    { pass: 70, top: 85, unit: '%' },
  nrs50:    { pass: 50, top: 70, unit: '%' },
  peg:      { pass: 60, top: 80, unit: '%' },
  selfcare: { pass: 60, top: 80, unit: '%' },
  diary:    { pass: 60, top: 80, unit: '%' },
  topbox:   { pass: 60, top: 80, unit: '%' },
  csat:     { pass: 50, top: 70, unit: '%' },
  value:    { pass: 70, top: 85, unit: '%' },
  retain:   { pass: 50, top: 70, unit: '%' },
  first:    { pass: 60, top: 80, unit: '%' },
  rate:     { pass: 60, top: 80, unit: '%' },
};
const MIN_N = 100; // これ未満は誤差が大きい参考値

// ===================== 設問 =====================
// 尺度（答えの選び方）は3種類にそろえる
//  ・0〜10の11段階：国際標準（NPS、痛みの強さ＝NRS、生活への支障＝PEG）
//  ・7段階：PGIC（国際標準の改善度）だけ
//  ・5段階：それ以外の評価と頻度すべて。「とても〜／〜／どちらともいえない／あまり〜ない／全く〜ない」の形
//    対象外の人がいる設問だけ、段階の外に「該当しない」などを1つ足す
//  ※ 通院期間・年代などの属性は「区分」なので、選択肢の数は内容に合わせる
const AGREE5 = ['とてもそう思う', 'そう思う', 'どちらともいえない', 'あまりそう思わない', '全くそう思わない'];
const FEEL5 = ['とても感じる', '感じる', 'どちらともいえない', 'あまり感じない', '全く感じない'];
const FEEL_OK = FEEL5.slice(0, 2);
const SAT5 = ['とても満足', '満足', 'どちらともいえない', 'あまり満足していない', '全く満足していない'];
const RETAIN5 = ['とても続けたい', '続けたい', 'どちらともいえない', 'あまり続けたくない', '全く続けたくない'];
const FREQ5 = ['ほぼ毎日', '週3〜5日', '週1〜2日', '月に数回', 'ほとんどしていない'];
const ACTIVE = FREQ5.slice(0, 2); // 週3日以上
const PGIC7 = ['非常に良くなった', 'かなり良くなった', '少し良くなった', '変わらない',
  '少し悪くなった', 'かなり悪くなった', '非常に悪くなった'];
const NA = '該当しない';
const LONG_PERIODS = ['3〜6ヶ月', '6〜9ヶ月', '9〜12ヶ月', '1年以上'];
const NRS_HELP = '0＝痛みなし、10＝想像できる最悪の痛み（目安：1〜3＝軽い痛み、4〜6＝中くらいの痛み、7〜10＝強い痛み）';
const PEG_HELP = '0＝全く妨げなかった、10＝完全に妨げた';
const PICK_ONE = 'それぞれ、当てはまるものを1つお選びください。';

// 質問文はすべて「？」で終える（任意の設問は「？（任意）」）
function agree(key, title, opt) {
  opt = opt || {};
  return {
    key: key, type: 'choice', title: title, help: opt.help, group: opt.group,
    choices: opt.na ? AGREE5.concat([NA]) : AGREE5.slice(),
  };
}

function buildSurvey() {
  return [
    {
      title: null, // 1ページ目（NPSは必ず最初に聞く）
      items: [
        { key: 'nps', type: 'scale', min: 0, max: 10, labels: ['全く勧めない', 'ぜひ勧めたい'],
          title: '「' + CONFIG.brand + '」を、ご家族やご友人に勧める可能性はどのくらいありますか？',
          help: '0（全く勧めない）〜10（ぜひ勧めたい）の中からお選びください。' },
        { key: 'nps_reason', type: 'paragraph',
          title: 'その点数をつけた一番の理由は何ですか？' },
        { key: 'nps_driver', type: 'checkbox', max: 2, other: true,
          title: 'その点数に最も影響したことは何ですか？（2つまで）',
          choices: ['症状の改善・効果', '施術・技術の質', '説明のわかりやすさ', 'スタッフの対応・気遣い',
            '担当者間の引き継ぎ', '自宅での運動（セルフケア）の指導', '認知行動療法・ダイアリー', '料金・費用',
            '予約の取りやすさ・待ち時間', '立地・通いやすさ', '院内の清潔さ・雰囲気'] },
      ],
    },
    {
      title: '治療の成果について',
      help: '痛みの強さと生活への影響は、0〜10の目盛りでお聞きします。いちばん近い数字を1つお選びください。',
      items: [
        // PGIC（Patient Global Impression of Change）：国際標準の7段階
        { key: 'pgic', type: 'choice',
          title: '通い始めた頃と比べて、今の症状はいかがですか？',
          choices: PGIC7.slice() },
        // NRS（Numerical Rating Scale）：痛みの強さの国際標準。30%以上の軽減＝意味のある改善
        { key: 'nrs_before', type: 'scale', min: 0, max: 10, labels: ['痛みなし', '想像できる最悪の痛み'],
          title: '通い始めた頃、平均的な痛みはどのくらいでしたか？', help: NRS_HELP },
        { key: 'nrs_now', type: 'scale', min: 0, max: 10, labels: ['痛みなし', '想像できる最悪の痛み'],
          title: '最近1週間の、平均的な痛みはどのくらいですか？', help: NRS_HELP },
        // PEG（Krebs 2009）：痛みの強さ＋生活の楽しみ＋日常の活動の3問平均。BPI（簡易疼痛調査票）の短縮版
        { key: 'peg_enjoy', type: 'scale', min: 0, max: 10, labels: ['全く妨げなかった', '完全に妨げた'],
          title: '最近1週間、痛みは生活の楽しみをどのくらい妨げましたか？', help: PEG_HELP },
        { key: 'peg_activity', type: 'scale', min: 0, max: 10, labels: ['全く妨げなかった', '完全に妨げた'],
          title: '最近1週間、痛みは日常の活動（仕事・家事・外出など）をどのくらい妨げましたか？', help: PEG_HELP },
        { key: 'expect', type: 'choice',
          title: 'このまま通い続けると、さらに良くなると感じますか？',
          choices: FEEL5.slice() },
        { key: 'selfcare', type: 'choice',
          title: 'ご自宅での運動（セルフケア）は、どのくらいできていますか？',
          choices: FREQ5.concat(['運動の指導を受けていない']) },
      ],
    },
    {
      title: '治療の質・説明について',
      help: PICK_ONE,
      items: [
        agree('q_explain', '痛みの原因と、治療の計画・ゴールについて、わかりやすい説明を受けていますか？', { group: 'Q（治療の質）' }),
        agree('q_skill', '施術の技術・内容に納得していますか？', { group: 'Q（治療の質）' }),
        agree('q_handover', '担当者が変わっても、症状や経過がきちんと引き継がれていますか？',
          { group: 'Q（治療の質）', na: true, help: '判断できない場合は「該当しない」をお選びください。' }),
        agree('q_exercise', '自宅で行う運動のやり方が、よくわかっていますか？', { group: 'Q（治療の質）' }),
      ],
    },
    {
      title: '認知行動療法・ダイアリーについて',
      help: '痛みへの考え方や、日々の記録（ダイアリー）についてお伺いします。' + PICK_ONE,
      items: [
        { key: 'k_diary_use', type: 'choice',
          title: 'ダイアリー（日々の痛みや生活の記録）は、どのくらい記入していますか？',
          choices: FREQ5.concat(['ダイアリーを使っていない・知らない']) },
        agree('k_diary', 'ダイアリーは、体の状態や痛みのパターンに気づくのに役立っていますか？',
          { group: 'K（認知・ダイアリー）', na: true, help: 'ダイアリーを使っていない方は「該当しない」をお選びください。' }),
        agree('k_cbt', '認知行動療法（痛みへの考え方や生活習慣を一緒に見直す時間）は、痛みの改善に役立っていますか？',
          { group: 'K（認知・ダイアリー）', na: true, help: '受けていない、またはわからない場合は「該当しない」をお選びください。' }),
        agree('k_mind', '痛みに対する考え方や向き合い方は、良い方向に変わりましたか？', { group: 'K（認知・ダイアリー）' }),
      ],
    },
    {
      title: 'スタッフの対応・気遣いについて',
      help: PICK_ONE,
      items: [
        agree('s_greet', '挨拶やお出迎え・お見送りは気持ちよいですか？', { group: 'S（気遣い・サービス）' }),
        agree('s_care', '身体の状態や気持ちに寄り添った対応をしてもらえていますか？', { group: 'S（気遣い・サービス）' }),
        agree('s_talk', '不安や要望を、遠慮せずに相談できますか？', { group: 'S（気遣い・サービス）' }),
        agree('s_personal', '名前で呼ぶ、前回の話を覚えているなど、「自分を大切にしてくれている」と感じますか？', { group: 'S（気遣い・サービス）' }),
      ],
    },
    {
      title: '予約・待ち時間について',
      help: PICK_ONE,
      items: [
        agree('s_reserve', '希望する日時に、予約が取りやすいですか？', { group: 'S（予約・待ち時間）' }),
        agree('s_wait', '来院してから施術が始まるまでの待ち時間は、気にならない程度ですか？', { group: 'S（予約・待ち時間）' }),
        agree('s_booking', '予約やLINEでの連絡に、すぐ対応してもらえていますか？', { group: 'S（予約・待ち時間）' }),
      ],
    },
    {
      title: '院内環境・清潔感について',
      help: PICK_ONE,
      items: [
        agree('c_clean', '院内（受付・施術室・トイレなど）は清潔に保たれていますか？', { group: 'C（清潔感）' }),
        agree('c_staff', 'スタッフの身だしなみ（髪・爪・ユニフォーム・においなど）に清潔感がありますか？', { group: 'C（清潔感）' }),
      ],
    },
    {
      title: '総合評価・今後について',
      items: [
        { key: 'csat', type: 'choice',
          title: '総合的に見て、' + CONFIG.brand + 'にどのくらい満足していますか？',
          choices: SAT5.slice() },
        { key: 'value_outcome', type: 'choice',
          title: '治療の成果（痛みや体の改善）だけで考えると、お支払いいただいている費用に見合う価値を感じますか？',
          choices: FEEL5.slice() },
        { key: 'value_total', type: 'choice',
          title: '説明やスタッフの対応、通いやすさなども含めて総合的に考えると、費用に見合う価値を感じますか？',
          choices: FEEL5.slice() },
        { key: 'retain', type: 'choice',
          title: '治療期間が終わった後も、体のメンテナンスのために通い続けたいと思いますか？',
          help: 'すでに再契約・メンテナンスで通っている方も、今のお気持ちでお答えください。',
          choices: RETAIN5.slice() },
        { key: 'retain_cond', type: 'checkbox', required: false, other: true,
          title: '通い続けやすくなる条件はありますか？（任意・複数選択可）',
          choices: ['料金がもう少し手頃', '月1〜4回など、通う回数が少ないプラン', '予約が取りやすい・時間の融通が利く',
            '効果をもっと実感できる', '自宅ケアのサポート（資料・動画など）'] },
        { key: 'first', type: 'choice',
          title: 'これから先、体の痛みで困ったときに、最初に相談するのはどこですか？',
          choices: [CONFIG.brand, '整形外科などの病院', '整骨院・接骨院', '整体・マッサージ',
            '自分で対処する（市販薬・ストレッチなど）', 'まだわからない'] },
      ],
    },
    {
      title: 'あなたについて',
      help: '集計のためにお伺いします。匿名のため、個人が特定されることはありません。',
      items: [
        { key: 'clinic', type: 'choice', onlyIf: function () { return CONFIG.clinics.length > 0; },
          title: 'ご利用の院はどちらですか？',
          help: '院ごとのURLから開いた方は、すでに選ばれています。',
          choices: CONFIG.clinics },
        { key: 'period', type: 'choice',
          title: '通院を始めてから、どのくらいになりますか？',
          choices: ['1ヶ月未満', '1〜3ヶ月'].concat(LONG_PERIODS) },
        { key: 'status', type: 'choice',
          title: '現在の通院状況とプランは、どれに当てはまりますか？',
          choices: ['6ヶ月プランで通院中', '12ヶ月プランで通院中', '再契約・メンテナンスで通院中',
            '治療期間が終わり、今は通っていない', '途中で通院をやめた'] },
        { key: 'freq', type: 'choice',
          title: '最近1ヶ月の、実際の通院ペースはどのくらいですか？',
          choices: ['週2回以上', '週1回くらい', '2週に1回くらい', '月1回以下', '今は通っていない'] },
        { key: 'area', type: 'checkbox', other: true,
          title: 'お悩みの部位はどこですか？（複数選択可）',
          choices: ['腰', '首・肩', '背中', '膝', '股関節', '足・足首', '手・肘', 'しびれ'] },
        { key: 'chronic', type: 'choice',
          title: '通い始める前、その痛みはどのくらいの期間続いていましたか？',
          choices: ['3ヶ月未満', '3ヶ月〜1年', '1〜5年', '5年以上'] },
        { key: 'gender', type: 'choice', title: '性別は、どれに当てはまりますか？', choices: ['女性', '男性', '回答しない'] },
        { key: 'age', type: 'choice', title: '年代は、どれに当てはまりますか？',
          choices: ['20代以下', '30代', '40代', '50代', '60代', '70代', '80代以上', '回答しない'] },
      ],
    },
    {
      title: '最後に、ご意見をお聞かせください',
      items: [
        { key: 'improve', type: 'paragraph', required: false,
          title: 'サービスやスタッフの対応、院内の環境などで、【改善したらもっと良くなる点】はありますか？（任意）' },
        { key: 'praise', type: 'paragraph', required: false,
          title: 'サービスやスタッフの対応、院内の環境などで、【すごいと思う、良い点】はありますか？（任意）' },
        CONFIG.therapists.length ? {
          key: 'therapist', type: 'choice', required: false, other: true,
          title: '痛みの改善に一番力になってくれたセラピストは、どなたですか？（任意）',
          help: '1人お選びください。一覧にない場合は「その他」に名前をお書きください。スタッフの励みと表彰に活用させていただきます。',
          choices: CONFIG.therapists.concat([NO_THERAPIST]),
        } : {
          key: 'therapist', type: 'text', required: false,
          title: '痛みの改善に一番力になってくれたセラピストは、どなたですか？（任意）',
          help: '名字やニックネームだけでも構いません。スタッフの励みと表彰に活用させていただきます。',
        },
        { key: 'other', type: 'paragraph', required: false,
          title: 'その他、何か伝えたいことはありますか？（任意）',
          help: 'ご自由にお書きください。' },
      ],
    },
  ];
}

function surveyItem(key) {
  let found = null;
  buildSurvey().forEach(function (p) {
    p.items.forEach(function (q) { if (q.key === key) found = q; });
  });
  return found;
}

function description() {
  return [
    'いつも' + CONFIG.brand + 'をご利用いただき、誠にありがとうございます。',
    '私たちは「痛みでお困りの方が、最初に選ぶ場所」になることを目指しています。',
    '皆さまの率直なお声を、治療とサービスの改善に必ず活かしてまいります。',
    '',
    '・所要時間：約9分（選択式が中心です。最後の自由記述はすべて任意です）',
    '・このアンケートは匿名です。お名前やご連絡先は伺いません。',
    '　回答内容によってご本人が特定されることはありません。',
    '・回答期限：' + CONFIG.deadline,
  ].join('\n');
}

function thanks() {
  return [
    'アンケートへのご協力、誠にありがとうございました。',
    'いただいたお声は、私をはじめマネージャー陣で一つひとつ大切に拝見し、',
    '「もっと治せる環境」「より良いサービス」をご提供できるよう、今後の改善に必ず活かしてまいります。',
    '今後とも' + CONFIG.brand + 'をよろしくお願いいたします。',
    CONFIG.signature,
  ].join('\n');
}

// ===================== フォーム作成 =====================
function createSurvey() {
  const form = FormApp.create(CONFIG.title);
  form.setDescription(description())
    .setProgressBar(true)
    .setCollectEmail(false)
    .setConfirmationMessage(thanks());

  const keyById = {};
  let clinicItem = null;
  buildSurvey().forEach(function (page) {
    if (page.title) {
      form.addPageBreakItem().setTitle(page.title).setHelpText(page.help || '');
    }
    page.items.forEach(function (q) {
      if (q.onlyIf && !q.onlyIf()) return;
      const item = addItem(form, q);
      keyById[String(item.getId())] = q.key;
      if (q.key === 'clinic') clinicItem = item;
    });
  });

  const ss = SpreadsheetApp.create(CONFIG.title + '（回答）');
  const urlSheet = ss.getSheets()[0].setName('配布用URL'); // 回答シートが追加される前に確保
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());

  PropertiesService.getScriptProperties().setProperties({
    FORM_ID: form.getId(),
    ITEM_KEYS: JSON.stringify(keyById),
  });

  // 配布用URL：共通（院を選んでもらう）＋ 院ごと（院が選択済み）
  const urls = [['配布先', 'URL（フォームを「公開」すると使えます）'],
    ['全院共通（回答者が院を選ぶ）', form.getPublishedUrl()]];
  if (clinicItem) {
    CONFIG.clinics.forEach(function (c) {
      urls.push([c + '用（院が選択済み）',
        form.createResponse().withItemResponse(clinicItem.createResponse(c)).toPrefilledUrl()]);
    });
  }
  urlSheet.getRange(1, 1, urls.length, 2).setValues(urls);

  Logger.log('フォーム編集URL: ' + form.getEditUrl());
  urls.slice(1).forEach(function (u) { Logger.log(u[0] + ': ' + u[1]); });
  Logger.log('回答スプレッドシート（「配布用URL」シートにも同じURLがあります）: ' + ss.getUrl());
}

function addItem(form, q) {
  let item;
  switch (q.type) {
    case 'scale':
      item = form.addScaleItem().setBounds(q.min, q.max).setLabels(q.labels[0], q.labels[1]);
      break;
    case 'choice':
      item = form.addMultipleChoiceItem().setChoiceValues(q.choices);
      if (q.other) item.showOtherOption(true);
      break;
    case 'checkbox':
      item = form.addCheckboxItem().setChoiceValues(q.choices);
      if (q.other) item.showOtherOption(true);
      if (q.max) {
        item.setValidation(FormApp.createCheckboxValidation().requireSelectAtMost(q.max).build());
      }
      break;
    case 'list':
      item = form.addListItem().setChoiceValues(q.choices);
      break;
    case 'paragraph':
      item = form.addParagraphTextItem();
      break;
    case 'text':
      item = form.addTextItem();
      break;
    default:
      throw new Error('不明な設問タイプ: ' + q.type);
  }
  item.setTitle(q.title).setRequired(q.required !== false);
  if (q.help) item.setHelpText(q.help);
  return item;
}

// ===================== 集計（基準値との照合） =====================
function summarize() {
  const props = PropertiesService.getScriptProperties();
  const formId = props.getProperty('FORM_ID');
  if (!formId) throw new Error('先に createSurvey を実行してください。');
  const keyById = JSON.parse(props.getProperty('ITEM_KEYS') || '{}');
  const form = FormApp.openById(formId);

  const rows = form.getResponses().map(function (r) {
    const o = {};
    r.getItemResponses().forEach(function (ir) {
      const key = keyById[String(ir.getItem().getId())];
      if (key) o[key] = ir.getResponse();
    });
    return o;
  });

  const tables = computeKpis(rows);
  writeSummary(form, tables);
}

function num(v) {
  return (v === undefined || v === null || v === '') ? NaN : Number(v);
}

function npsStats(rows) {
  const vals = rows.map(function (r) { return num(r.nps); }).filter(function (v) { return !isNaN(v); });
  const n = vals.length;
  if (!n) return null;
  const p = vals.filter(function (v) { return v >= 9; }).length / n;
  const d = vals.filter(function (v) { return v <= 6; }).length / n;
  return {
    n: n, promoters: p * 100, detractors: d * 100, value: (p - d) * 100,
    moe: 1.96 * Math.sqrt((p + d - Math.pow(p - d, 2)) / n) * 100,
  };
}

// okValues に当てはまる割合（exclude の回答は分母から除く）
function share(rows, key, okValues, exclude) {
  exclude = exclude || [];
  const vals = rows.map(function (r) { return r[key]; }).filter(function (v) {
    return v !== undefined && v !== '' && exclude.indexOf(v) < 0;
  });
  if (!vals.length) return null;
  const ok = vals.filter(function (v) { return okValues.indexOf(v) >= 0; }).length;
  return { n: vals.length, value: ok / vals.length * 100 };
}

// NRSが threshold（0.3＝30%）以上下がった人の割合（通い始めに痛みがあった人のうち）
function nrsShare(rows, threshold) {
  const pairs = rows.map(function (r) { return [num(r.nrs_before), num(r.nrs_now)]; })
    .filter(function (p) { return !isNaN(p[0]) && !isNaN(p[1]) && p[0] > 0; });
  if (!pairs.length) return null;
  const ok = pairs.filter(function (p) { return (p[0] - p[1]) / p[0] >= threshold; }).length;
  const avgB = pairs.reduce(function (s, p) { return s + p[0]; }, 0) / pairs.length;
  const avgA = pairs.reduce(function (s, p) { return s + p[1]; }, 0) / pairs.length;
  return { n: pairs.length, value: ok / pairs.length * 100, before: avgB, after: avgA };
}

// PEG（痛みの強さ・生活の楽しみ・日常の活動の3問平均、四捨五入）が3以下＝支障が軽い人の割合
function pegShare(rows) {
  const scores = rows.map(function (r) { return (num(r.nrs_now) + num(r.peg_enjoy) + num(r.peg_activity)) / 3; })
    .filter(function (v) { return !isNaN(v); });
  if (!scores.length) return null;
  const ok = scores.filter(function (v) { return Math.round(v) <= 3; }).length;
  const avg = scores.reduce(function (a, b) { return a + b; }, 0) / scores.length;
  return { n: scores.length, value: ok / scores.length * 100, avg: avg };
}

// 誤差（95%）を引いても基準を超えていれば「確実」、超えていなければ「誤差内」
function judge(value, t, moe) {
  if (value === null || value === undefined || isNaN(value)) return '－';
  moe = moe || 0;
  if (value - moe >= t.top) return '◎ 日本一基準';
  if (value >= t.top) return '◎ 日本一基準（誤差内）';
  if (value - moe >= t.pass) return '○ 合格';
  if (value >= t.pass) return '○ 合格（誤差内）';
  return '× 未達';
}

function moeOf(res, unit) {
  if (!res || !res.n) return 0;
  if (res.moe !== undefined) return res.moe;
  if (unit !== '%') return 0;
  const p = res.value / 100;
  return 1.96 * Math.sqrt(p * (1 - p) / res.n) * 100;
}

function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return NaN;
  const mx = xs.reduce(function (a, b) { return a + b; }, 0) / n;
  const my = ys.reduce(function (a, b) { return a + b; }, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) * (xs[i] - mx);
    syy += (ys[i] - my) * (ys[i] - my);
  }
  return (sxx && syy) ? sxy / Math.sqrt(sxx * syy) : NaN;
}

function r2(v) {
  if (isNaN(v)) return '－';
  const s = v.toFixed(2);
  return s === '-0.00' ? '0.00' : s;
}

function fmt(v, unit) {
  if (v === null || v === undefined || isNaN(v)) return '－';
  const s = (Math.round(v * 10) / 10).toFixed(1);
  return unit === 'pt' ? (v > 0 ? '+' : '') + s : s + '%';
}

function computeKpis(rows) {
  const longRows = rows.filter(function (r) { return LONG_PERIODS.indexOf(r.period) >= 0; });
  const kpi = [];
  function add(area, label, scope, res, t, note) {
    const v = res ? res.value : null;
    const m = moeOf(res, t.unit);
    kpi.push([area, label, scope, res ? res.n : 0, fmt(v, t.unit),
      fmt(t.pass, t.unit), fmt(t.top, t.unit), judge(v, t, m),
      (note || '') + (m ? '誤差±' + m.toFixed(1) + 'pt ' : '') +
      (res && res.n < MIN_N ? '（n<' + MIN_N + '：参考値）' : '')]);
  }

  // 0. 回答率（配布数を入れた場合）
  if (CONFIG.sent > 0) {
    add('総合', '回答率（回答数÷配布数）', '配布した全員',
      { n: CONFIG.sent, value: rows.length / CONFIG.sent * 100, moe: 0 }, TARGETS.rate,
      '低いと、満足している人だけが答えて高めに出る ');
  }

  // 1. NPS
  const nps = npsStats(rows);
  add('総合', 'NPS（推奨9-10 − 批判0-6）', '全員', nps, TARGETS.nps,
    nps ? '推奨' + fmt(nps.promoters, '%') + '／批判' + fmt(nps.detractors, '%') + ' ' : '');
  const npsLong = npsStats(longRows);
  add('総合', 'NPS', '通院3ヶ月以上', npsLong, TARGETS.nps, '');

  // 2. 成果（改善率）
  add('成果', '改善率（PGIC「かなり良くなった」以上）', '通院3ヶ月以上',
    share(longRows, 'pgic', PGIC7.slice(0, 2)), TARGETS.pgic, '');
  add('成果', '改善率（PGIC「かなり良くなった」以上）', '全員',
    share(rows, 'pgic', PGIC7.slice(0, 2)), TARGETS.pgic, '');
  const n30 = nrsShare(longRows, 0.3);
  add('成果', '痛み(NRS)が30%以上軽減した人の割合', '通院3ヶ月以上', n30, TARGETS.nrs30,
    n30 ? '平均NRS ' + n30.before.toFixed(1) + '→' + n30.after.toFixed(1) + ' ' : '');
  add('成果', '痛み(NRS)が50%以上軽減した人の割合', '通院3ヶ月以上', nrsShare(longRows, 0.5), TARGETS.nrs50, '');
  const peg = pegShare(longRows);
  add('成果', '生活への支障が軽い人の割合（PEG 3以下）', '通院3ヶ月以上', peg, TARGETS.peg,
    peg ? '平均PEG ' + peg.avg.toFixed(1) + ' ' : '');
  add('成果', 'セルフケア実践率（週3日以上）', '全員',
    share(rows, 'selfcare', ACTIVE), TARGETS.selfcare, '');
  add('成果', '改善の見込み（「とても感じる」）', '全員',
    share(rows, 'expect', [FEEL5[0]]), TARGETS.topbox, '');
  add('認知', 'ダイアリー記入率（週3日以上）', '全員',
    share(rows, 'k_diary_use', ACTIVE), TARGETS.diary, '');

  // 3. Q・S・C（最高評価＝「とてもそう思う」の割合）
  const agreeItems = [];
  buildSurvey().forEach(function (p) {
    p.items.forEach(function (q) { if (q.group) agreeItems.push(q); });
  });
  agreeItems.forEach(function (q) {
    add(q.group, q.title, '全員', share(rows, q.key, ['とてもそう思う'], [NA]), TARGETS.topbox, '');
  });

  // 4. 価値・継続
  add('総合', '総合満足度（「とても満足」）', '全員', share(rows, 'csat', [SAT5[0]]), TARGETS.csat, '');
  add('価値', '成果に見合う価値（「感じる」以上）', '全員',
    share(rows, 'value_outcome', FEEL_OK), TARGETS.value, '');
  add('価値', '総合的に見た価値（「感じる」以上）', '全員',
    share(rows, 'value_total', FEEL_OK), TARGETS.value, '');
  add('継続', '継続意向（「とても続けたい」）', '全員',
    share(rows, 'retain', [RETAIN5[0]]), TARGETS.retain, '');
  add('継続', '第一選択率（痛みで困ったら最初に' + CONFIG.brand + '）', '全員',
    share(rows, 'first', [CONFIG.brand]), TARGETS.first, '');

  // 5. 重要度×満足度（NPSとの相関で重要度を推定）
  const score = {};
  AGREE5.forEach(function (c, i) { score[c] = 5 - i; });
  const vscore = {};
  FEEL5.forEach(function (c, i) { vscore[c] = 5 - i; });
  const corr = function (key, yOf) {
    const xs = [], ys = [];
    rows.forEach(function (r) {
      const s = score[r[key]];
      const y = yOf(r);
      if (s !== undefined && y !== undefined && !isNaN(y)) { xs.push(s); ys.push(y); }
    });
    return pearson(xs, ys);
  };
  const imp = agreeItems.map(function (q) {
    const tb = share(rows, q.key, ['とてもそう思う'], [NA]);
    return { q: q, r: corr(q.key, function (r) { return num(r.nps); }),
      rv: corr(q.key, function (r) { return vscore[r.value_total]; }), topbox: tb ? tb.value : NaN };
  });
  const rs = imp.map(function (x) { return x.r; }).filter(function (v) { return !isNaN(v); }).sort(function (a, b) { return a - b; });
  const med = rs.length ? rs[Math.floor(rs.length / 2)] : NaN;
  const rank = function (x) { return isNaN(x.r) ? -9 : x.r; };
  const matrix = imp.slice().sort(function (a, b) { return rank(b) - rank(a); }).map(function (x) {
    let label = '－';
    if (!isNaN(x.r) && !isNaN(x.topbox)) {
      const important = x.r >= med;
      const good = x.topbox >= TARGETS.topbox.pass;
      label = important ? (good ? '強み（維持・PR）' : '★最優先で改善') : (good ? '維持' : '改善（優先度中）');
    }
    return [x.q.group, x.q.title, r2(x.r), fmt(x.topbox, '%'), label, r2(x.rv)];
  });

  // 5b. 費用に見合う価値の内訳（成果に対して × 総合的に）
  const VQ = [
    [true, true, '成果にも総合にも価値を感じる', '強み。紹介や再契約の案内に活かす'],
    [true, false, '成果には感じるが、総合では感じない', '成果は出ている。料金体系・予約・待ち時間・接遇など、成果以外を見直す'],
    [false, true, '総合では感じるが、成果には感じない', '対応には満足。改善の実感を高める（経過の見える化・説明・治療計画）'],
    [false, false, 'どちらにも感じない', '最優先。改善が出ているかを確認し、出ていなければ治療計画を見直す'],
  ];
  const vrows = rows.filter(function (r) { return FEEL5.indexOf(r.value_outcome) >= 0 && FEEL5.indexOf(r.value_total) >= 0; });
  const valueSplit = VQ.map(function (v) {
    const k = vrows.filter(function (r) {
      return (FEEL_OK.indexOf(r.value_outcome) >= 0) === v[0] && (FEEL_OK.indexOf(r.value_total) >= 0) === v[1];
    }).length;
    return [v[2], k, vrows.length ? fmt(k / vrows.length * 100, '%') : '－', v[3]];
  });

  // 6. 点数の理由（推奨者・中立者・批判者別）
  const groups = { '推奨者(9-10)': [], '中立者(7-8)': [], '批判者(0-6)': [] };
  rows.forEach(function (r) {
    const v = num(r.nps);
    if (isNaN(v)) return;
    const g = v >= 9 ? '推奨者(9-10)' : (v >= 7 ? '中立者(7-8)' : '批判者(0-6)');
    groups[g].push(r);
  });
  // 設問の選択肢順に並べ、「その他」の自由記入は後ろに付ける
  const reasonList = surveyItem('nps_driver').choices.slice();
  rows.forEach(function (r) {
    (Array.isArray(r.nps_driver) ? r.nps_driver : []).forEach(function (c) {
      if (reasonList.indexOf(c) < 0) reasonList.push(c);
    });
  });
  const drivers = reasonList.map(function (c) {
    return [c].concat(Object.keys(groups).map(function (g) {
      const list = groups[g];
      if (!list.length) return '－';
      const k = list.filter(function (r) { return Array.isArray(r.nps_driver) && r.nps_driver.indexOf(c) >= 0; }).length;
      return fmt(k / list.length * 100, '%');
    }));
  });

  // 7. クロス集計（属性ごとに主要指標を並べる。n<30の行は参考値）
  const AGE3 = { '20代以下': '50代以下', '30代': '50代以下', '40代': '50代以下', '50代': '50代以下',
    '60代': '60代', '70代': '70代以上', '80代以上': '70代以上' };
  const AXES = [
    ['院', 'clinic', CONFIG.clinics.length ? CONFIG.clinics : []],
    ['通院期間', 'period', ['1ヶ月未満', '1〜3ヶ月'].concat(LONG_PERIODS)],
    ['通院状況・プラン', 'status', null],
    ['通院ペース', 'freq', null],
    ['痛みの期間（慢性度）', 'chronic', null],
    ['年代（3区分）', 'age3', ['50代以下', '60代', '70代以上']],
    ['性別', 'gender', ['女性', '男性']],
    ['ダイアリーの記入', 'k_diary_use', null],
    ['認知行動療法が役立っているか', 'k_cbt', null],
  ];
  rows.forEach(function (r) { if (AGE3[r.age]) r.age3 = AGE3[r.age]; });
  const cross = [];
  AXES.forEach(function (ax) {
    const values = ax[2] || (surveyItem(ax[1]) ? surveyItem(ax[1]).choices : []);
    if (!values.length) return;
    cross.push(['【' + ax[0] + '】']);
    values.forEach(function (v) {
      const sub = rows.filter(function (r) { return r[ax[1]] === v; });
      const s = npsStats(sub);
      const pct = function (key, ok) { const x = share(sub, key, ok); return x ? fmt(x.value, '%') : '－'; };
      cross.push([v, sub.length, s ? fmt(s.value, 'pt') : '－',
        pct('pgic', PGIC7.slice(0, 2)),
        pct('csat', [SAT5[0]]),
        pct('value_outcome', FEEL_OK),
        pct('value_total', FEEL_OK),
        pct('retain', [RETAIN5[0]]),
        pct('first', [CONFIG.brand]),
        sub.length && sub.length < 30 ? '参考値（n<30）' : '']);
    });
  });

  // 9. 痛みの改善に一番力になったセラピスト（一覧の全員を0件から数える。「その他」の記入は表記をそろえて追加）
  const skip = ['', 'なし', '特になし', 'とくになし', 'わからない', '分からない', '不明', '-', '－', NO_THERAPIST];
  const norm = function (v) {
    return String(v).replace(/[\s　]+/g, '').replace(/(先生|せんせい|さん|様|くん|君)$/, '');
  };
  const tally = {};
  CONFIG.therapists.forEach(function (t) { tally[norm(t)] = 0; });
  let picked = 0;
  rows.forEach(function (r) {
    if (!r.therapist) return;
    const name = norm(r.therapist);
    if (skip.indexOf(name) >= 0 || skip.indexOf(r.therapist) >= 0) return;
    tally[name] = (tally[name] || 0) + 1;
    picked++;
  });
  const therapists = Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; })
    .map(function (k) { return [k, tally[k], picked ? fmt(tally[k] / picked * 100, '%') : '－']; });

  return { n: rows.length, kpi: kpi, matrix: matrix, valueSplit: valueSplit, drivers: drivers, groups: groups,
    cross: cross, therapists: therapists };
}

function writeSummary(form, t) {
  let ssId = null;
  try { ssId = form.getDestinationId(); } catch (e) { ssId = null; }
  const ss = ssId ? SpreadsheetApp.openById(ssId) : SpreadsheetApp.create(form.getTitle() + ' KPIサマリー');
  let sh = ss.getSheetByName('KPIサマリー');
  if (sh) sh.clear(); else sh = ss.insertSheet('KPIサマリー', 0);

  const W = 10;
  const out = [];
  function line(cells) {
    const row = cells.slice(0, W);
    while (row.length < W) row.push('');
    out.push(row);
  }
  line(['KPIサマリー', '集計日時: ' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm'), '回答数: ' + t.n]);
  line([]);
  line(['■ 基準値との照合']);
  line(['領域', '指標', '対象', '回答数', '実績', '合格ライン', '日本一基準', '判定', '備考']);
  t.kpi.forEach(line);
  line([]);
  line(['■ 重要度×満足度（重要度＝NPSとの相関、満足度＝「とてもそう思う」の割合）']);
  line(['領域', '項目', '重要度(相関)', '最高評価の割合', '打ち手', '総合的な価値との相関']);
  t.matrix.forEach(line);
  line(['※「総合的な価値との相関」が高い項目ほど、良くなると「費用に見合う」と感じる人が増えやすい']);
  line([]);
  line(['■ 費用に見合う価値の内訳（成果に対して × 総合的に）']);
  line(['区分', '人数', '割合', '打ち手']);
  t.valueSplit.forEach(line);
  line([]);
  line(['■ 点数に影響したこと（各グループのうち、その項目を選んだ人の割合）']);
  line(['理由'].concat(Object.keys(t.groups).map(function (g) { return g + ' n=' + t.groups[g].length; })));
  t.drivers.forEach(line);
  line([]);
  line(['■ クロス集計（属性ごとの主要指標）']);
  line(['区分', '回答数', 'NPS', '改善率', '総合満足(とても満足)', '成果に見合う価値', '総合的な価値', '継続意向', '第一選択率', '備考']);
  t.cross.forEach(line);
  if (t.therapists.length) {
    line([]);
    line(['■ 痛みの改善に一番力になったセラピスト（担当している患者数が多いほど件数も多くなるため、担当人数で割って比べてください）']);
    line(['名前', '選ばれた件数', '割合（選んだ人のうち）']);
    t.therapists.forEach(line);
  }

  sh.getRange(1, 1, out.length, W).setValues(out);
  sh.getRange(1, 1, 1, W).setFontWeight('bold');
  sh.autoResizeColumns(1, W);
  Logger.log('KPIサマリーを更新しました: ' + ss.getUrl());
}
