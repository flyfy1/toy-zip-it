// Zip It: this toy's own interface text in five languages (toy-specific, not a shared file).
// The text every toy shares (names for the More menu, Share, About) lives in i18n.ts; this toy's name
// stays here until it is live.

const en = {
  name_zip: "Zip It",
  desc_zip: "The front of a winter jacket and its zip. Drag down and every tooth lets go with a click; flick it and it runs to the end by itself. Under the jacket is a fleece, under that a vest, under that a cardigan, because someone thinks you are cold. Four zips, four different sounds, nothing to win.",
  hint_zip: "Pull the zip down",
  share_zip: "Pull a zip. Hear every tooth:",
  share_zip_stat: "I zipped a jacket up and down {n} times. There were four layers under it.",
  zip_count: "{n} zips",
  zip_count_one: "1 zip",
  zip_care: ["MADE BY MUM", "100% worry", "Wear another one", "under this", "Keeps the chest warm", "Do not remove", "Hand knitted", "by Grandma, 2009"],
  zip_base: "Four layers and three heat packs. There is a kind of cold called 'your mum thinks you're cold'.",
  zip_mum: "Mum's coming",
  zip_chin: "All the way up. Mind your chin.",
  zip_r50: "50 zips. The jacket has no opinion.",
  zip_fast: "{n} teeth a second.",
  zip_snag: "Caught the lining. Back it up.",
}

const zhCN: typeof en = {
  name_zip: "一拉到底",
  desc_zip: "一件冬天外套的前襟和它的拉链。往下拉，每个齿都咔哒一声松开；一甩，它自己滑到底。外套里面是抓绒，抓绒里面是马甲，马甲里面是开衫，因为有人觉得你冷。四条拉链，四种声音，没有输赢。",
  hint_zip: "往下拉拉链",
  share_zip: "拉一条拉链，每个齿都听得见：",
  share_zip_stat: "我把拉链来回拉了 {n} 趟。里面一共穿了 4 层。",
  zip_count: "拉了 {n} 趟",
  zip_count_one: "拉了 1 趟",
  zip_care: ["妈妈牌", "成分：担心 100%", "里面再加一件", "", "护住心口", "不许脱", "奶奶手织", "2009 年"],
  zip_base: "一共 4 层，外加 3 片暖宝宝。有一种冷，叫你妈觉得你冷。",
  zip_mum: "妈来了",
  zip_chin: "拉到顶了。下巴还好吗。",
  zip_r50: "来回拉了 50 趟。外套没有意见。",
  zip_fast: "每秒 {n} 个齿。",
  zip_snag: "夹到里布了。往回退一点。",
}

const es: typeof en = {
  name_zip: "Abrígate",
  desc_zip: "La parte delantera de un abrigo de invierno y su cremallera. Tira hacia abajo y cada diente se suelta con un clic; dale un golpe y baja sola hasta el final. Debajo del abrigo hay un forro polar, debajo un chaleco y debajo una chaqueta de punto, porque alguien cree que tienes frío. Cuatro cremalleras, cuatro sonidos, nada que ganar.",
  hint_zip: "Baja la cremallera",
  share_zip: "Baja una cremallera. Oye cada diente:",
  share_zip_stat: "He subido y bajado una cremallera {n} veces. Debajo había cuatro capas.",
  zip_count: "{n} viajes",
  zip_count_one: "1 viaje",
  zip_care: ["HECHO POR MAMÁ", "100 % preocupación", "Ponte otra", "debajo", "Abriga el pecho", "No quitar", "Tejido a mano", "por la abuela, 2009"],
  zip_base: "Cuatro capas y tres parches de calor. Hay un frío que se llama 'tu madre cree que tienes frío'.",
  zip_mum: "Que viene mamá",
  zip_chin: "Hasta arriba. Cuidado con la barbilla.",
  zip_r50: "50 viajes. La chaqueta no opina.",
  zip_fast: "{n} dientes por segundo.",
  zip_snag: "Se ha enganchado el forro. Baja un poco.",
}

const fr: typeof en = {
  name_zip: "Ferme Ta Veste",
  desc_zip: "Le devant d'une doudoune et sa fermeture éclair. Tire vers le bas et chaque dent se libère avec un clic ; donne un coup sec et elle file jusqu'au bout toute seule. Sous la doudoune, une polaire, dessous un gilet sans manches, dessous un cardigan, parce que quelqu'un pense que tu as froid. Quatre fermetures, quatre sons, rien à gagner.",
  hint_zip: "Descends la fermeture",
  share_zip: "Descends une fermeture éclair. Écoute chaque dent :",
  share_zip_stat: "J'ai monté et descendu une fermeture {n} fois. Il y avait quatre couches dessous.",
  zip_count: "{n} allers-retours",
  zip_count_one: "1 aller-retour",
  zip_care: ["FAIT PAR MAMAN", "100 % inquiétude", "Mets-en un autre", "dessous", "Tient chaud au cœur", "Ne pas enlever", "Tricoté main", "par Mamie, 2009"],
  zip_base: "Quatre couches et trois chaufferettes. Il existe un froid qui s'appelle « ta mère pense que tu as froid ».",
  zip_mum: "Maman arrive",
  zip_chin: "Jusqu'en haut. Attention au menton.",
  zip_r50: "50 allers-retours. La veste n'a pas d'avis.",
  zip_fast: "{n} dents par seconde.",
  zip_snag: "La doublure est coincée. Redescends un peu.",
}

const ja: typeof en = {
  name_zip: "ファスナーじーっ",
  desc_zip: "冬のダウンジャケットの前とファスナー。下に引くと歯がひとつずつカチカチ外れ、はじくと最後まで勝手に走ります。ジャケットの下にはフリース、その下にベスト、その下にカーディガン。誰かがあなたは寒いと思っているから。4 本のファスナー、4 つの音、勝ち負けなし。",
  hint_zip: "ファスナーを下ろす",
  share_zip: "ファスナーを下ろす。歯の音がひとつずつ聞こえる：",
  share_zip_stat: "ファスナーを {n} 往復しました。中に 4 枚着ていました。",
  zip_count: "{n} 往復",
  zip_count_one: "1 往復",
  zip_care: ["おかあさん製", "心配 100%", "中にもう一枚", "着なさい", "おなかを冷やさない", "脱がないこと", "おばあちゃんの手編み", "2009 年"],
  zip_base: "4 枚重ね、カイロ 3 枚。「お母さんが寒いと思っている」という寒さがあります。",
  zip_mum: "お母さんが来た",
  zip_chin: "いちばん上まで。あごに注意。",
  zip_r50: "50 往復。上着に意見はありません。",
  zip_fast: "1 秒に {n} 歯。",
  zip_snag: "裏地をかんだ。少し戻して。",
}

export default { en, 'zh-CN': zhCN, es, fr, ja }
