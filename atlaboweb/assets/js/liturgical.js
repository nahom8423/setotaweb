/* ==========================================================================
   ATLABO liturgical calendar
   - Ethiopian <-> Gregorian conversion (pure arithmetic, no Intl dependency)
   - Ge'ez numerals
   - Weekly, monthly, fixed and movable feasts and fasts of the EOTC,
     with the service times this cathedral publishes.
   Exposes window.ATLABO_CAL. Dates are handled as UTC-noon Date objects
   that represent a calendar day in Atlanta.
   ========================================================================== */
(function (global) {
  "use strict";

  var TZ = "America/New_York";
  var ERA = 1723856; // Amete Mihret epoch offset

  var MONTHS_AM = ["መስከረም", "ጥቅምት", "ኅዳር", "ታኅሣሥ", "ጥር", "የካቲት", "መጋቢት", "ሚያዝያ", "ግንቦት", "ሰኔ", "ሐምሌ", "ነሐሴ", "ጳጉሜ"];
  var MONTHS_EN = ["Meskerem", "Tikimt", "Hidar", "Tahsas", "Tir", "Yekatit", "Megabit", "Miyazya", "Ginbot", "Sene", "Hamle", "Nehase", "Pagume"];
  var WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  /* ---------- Ge'ez numerals ---------- */
  var ONES = ["", "፩", "፪", "፫", "፬", "፭", "፮", "፯", "፰", "፱"];
  var TENS = ["", "፲", "፳", "፴", "፵", "፶", "፷", "፸", "፹", "፺"];
  function two(n) { return n <= 0 ? "" : n < 10 ? ONES[n] : TENS[Math.floor(n / 10)] + ONES[n % 10]; }
  function geez(value) {
    var n = Math.floor(Number(value));
    if (!isFinite(n) || n <= 0) return String(value);
    var out = "";
    var tenThousands = Math.floor(n / 10000);
    var rest = n % 10000;
    var hundreds = Math.floor(rest / 100);
    var rem = rest % 100;
    if (tenThousands) out += (tenThousands === 1 ? "" : geez(tenThousands)) + "፼";
    if (hundreds) out += (hundreds === 1 ? "" : two(hundreds)) + "፻";
    if (rem) out += two(rem);
    return out;
  }

  /* ---------- Day arithmetic ---------- */
  function utc(y, m, d) { return new Date(Date.UTC(y, m - 1, d, 12)); } // m is 1-based
  function addDays(date, n) { var d = new Date(date.getTime()); d.setUTCDate(d.getUTCDate() + n); return d; }
  function sameDay(a, b) { return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth() && a.getUTCDate() === b.getUTCDate(); }
  function between(d, a, b) { return d.getTime() >= a.getTime() && d.getTime() <= b.getTime(); }
  function ymd(d) { return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0"); }

  function gregToJdn(y, m, d) {
    var a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }
  function jdnToGreg(j) {
    var a = j + 32044, b = Math.floor((4 * a + 3) / 146097), c = a - Math.floor(146097 * b / 4);
    var d = Math.floor((4 * c + 3) / 1461), e = c - Math.floor(1461 * d / 4), m = Math.floor((5 * e + 2) / 153);
    return { y: 100 * b + d - 4800 + Math.floor(m / 10), m: m + 3 - 12 * Math.floor(m / 10), d: e - Math.floor((153 * m + 2) / 5) + 1 };
  }
  function jdnToEth(j) {
    var r = (j - ERA) % 1461, n = (r % 365) + 365 * Math.floor(r / 1460);
    return { year: 4 * Math.floor((j - ERA) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460), month: Math.floor(n / 30) + 1, day: (n % 30) + 1 };
  }
  function ethToJdn(y, m, d) { return ERA + 365 + 365 * (y - 1) + Math.floor(y / 4) + 30 * m + d - 31; }

  function toEthiopic(date) {
    var e = jdnToEth(gregToJdn(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()));
    e.monthAm = MONTHS_AM[e.month - 1];
    e.monthEn = MONTHS_EN[e.month - 1];
    e.dayGeez = geez(e.day);
    e.yearGeez = geez(e.year);
    e.labelAm = e.monthAm + " " + e.dayGeez + " ፣ " + e.yearGeez;
    e.labelEn = e.monthEn + " " + e.day + ", " + e.year;
    return e;
  }
  function fromEthiopic(y, m, d) { var g = jdnToGreg(ethToJdn(y, m, d)); return utc(g.y, g.m, g.d); }

  /* Orthodox Pascha: Julian computus shifted to the Gregorian calendar. */
  function pascha(year) {
    var a = year % 4, b = year % 7, c = year % 19;
    var d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
    var month = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
    return addDays(utc(year, month, day), Math.floor(year / 100) - Math.floor(year / 400) - 2);
  }

  /* ---------- Local "today" in Atlanta ---------- */
  function localParts(now) {
    now = now || new Date();
    try {
      var parts = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(now);
      var get = function (t) { var p = parts.find(function (x) { return x.type === t; }); return p ? Number(p.value) : 0; };
      return { date: utc(get("year"), get("month"), get("day")), minutes: (get("hour") % 24) * 60 + get("minute") };
    } catch (err) {
      return { date: utc(now.getFullYear(), now.getMonth() + 1, now.getDate()), minutes: now.getHours() * 60 + now.getMinutes() };
    }
  }

  /* ---------- Images per kind (relative to site root) ---------- */
  var IMG = {
    genna: "assets/img/candle-800.webp",
    timket: "assets/img/procession-800.webp",
    meskel: "assets/img/priest-cross-800.webp",
    abo: "assets/img/deacons-crowns-800.webp",
    mary: "assets/img/kebero-mary-800.webp",
    palm: "assets/img/palm-800.webp",
    pascha: "assets/img/kebero-icons-800.webp",
    holyweek: "assets/img/elder-women-800.webp",
    lent: "assets/img/reading-netela-800.webp",
    fast: "assets/img/mother-daughter-candles-800.webp",
    apostles: "assets/img/altar-800.webp",
    newyear: "assets/img/hosanna-smile-800.webp",
    sunday: "assets/img/deacons-tsenatsel-800.webp",
    friday: "assets/img/elder-women-800.webp",
    saturday: "assets/img/reading-netela-800.webp",
    monthly: "assets/img/kebero-800.webp",
    quiet: "assets/img/candle-800.webp"
  };

  /* ---------- Weekly and monthly services ---------- */
  var WEEKLY = {
    0: { key: "sunday", title: "Sunday Divine Liturgy", short: "Divine Liturgy", am: "የእሁድ ቅዳሴ", time: "5:00 AM – 11:00 AM", start: 300, end: 660, desc: "Litany, Divine Liturgy, sermon and other services." },
    5: { key: "friday", title: "Friday Evening Prayer", short: "Evening Prayer", am: "የዓርብ ጸሎት", time: "6:00 PM – 7:30 PM", start: 1080, end: 1170, desc: "Evening prayer and sermon." },
    6: { key: "saturday", title: "Saturday Morning Prayer", short: "Morning Prayer", am: "የቅዳሜ ጸሎት", time: "6:00 AM – 7:30 AM", start: 360, end: 450, desc: "Morning prayers, litany and other services." }
  };
  var MONTHLY_DAYS = [5, 12, 21, 29];
  var MONTHLY_NAMES = { 5: "Abune Gebre Menfes Kidus", 12: "St. Michael the Archangel", 21: "St. Mary", 29: "Bale Wold" };
  var MONTHLY_AM = { 5: "አቡነ ገብረ መንፈስ ቅዱስ", 12: "ቅዱስ ሚካኤል", 21: "ቅድስት ማርያም", 29: "በዓለ ወልድ" };

  /* The saints remembered on each day of every Ethiopian month (the first is the
     best known). From the monthly table in the Folio app; please have the church check it. */
  var COMMEM = [null,
    ["ልደታ ለማርያም", "Lideta, the Nativity of St. Mary"],
    ["ታዴዎስ ሐዋርያ", "The Apostle Thaddeus"],
    ["በዓታ ለማርያም", "Ba'eta, the Entry of St. Mary"],
    ["ዮሐንስ ወልደ ነጎድጓድ", "St. John, Son of Thunder"],
    ["አቡነ ገብረ መንፈስ ቅዱስ", "Abune Gebre Menfes Kidus"],
    ["ኢየሱስ", "Iyesus"],
    ["ሥላሴ", "The Holy Trinity"],
    ["ማቴዎስ ወንጌላዊ", "St. Matthew the Evangelist"],
    ["ቶማስ ሐዋርያ", "The Apostle Thomas"],
    ["በዓለ መስቀል", "The Feast of the Cross"],
    ["ሐና ወኢያቄም", "Saints Hannah and Joachim"],
    ["ቅዱስ ሚካኤል", "St. Michael the Archangel"],
    ["እግዚአብሔር አብ", "God the Father"],
    ["አቡነ አረጋዊ", "Abune Aregawi"],
    ["ቂርቆስና ኢየሉጣ", "Saints Cyricus and Julitta"],
    ["ኪዳነ ምሕረት", "Kidane Mihret"],
    ["ቅዱስ እስጢፋኖስ", "St. Stephen"],
    ["ፊልጶስ ሐዋርያ", "The Apostle Philip"],
    ["ቅዱስ ገብርኤል", "St. Gabriel the Archangel"],
    ["ጽንሰታ ለማርያም", "The Conception of St. Mary"],
    ["ቅድስት ማርያም", "St. Mary"],
    ["ቅዱስ ዑራኤል", "St. Uriel the Archangel"],
    ["ቅዱስ ጊዮርጊስ", "St. George"],
    ["አቡነ ተክለ ሃይማኖት", "Abune Tekle Haymanot"],
    ["ቅዱስ መርቆሬዎስ", "St. Mercurius"],
    ["ሆሴዕ ነቢይ", "The Prophet Hosea"],
    ["መድኃኔ ዓለም", "Medhane Alem, Saviour of the World"],
    ["አማኑኤል", "Amanuel"],
    ["በዓለ ወልድ", "Bale Wold, the Feast of the Son"],
    ["ማርቆስ ወንጌላዊ", "St. Mark the Evangelist"]
  ];
  // Pagume (the short 13th month) is left out
  function commemoration(eth) {
    if (!eth || eth.month === 13 || !COMMEM[eth.day]) return null;
    return { day: eth.day, am: COMMEM[eth.day][0], en: COMMEM[eth.day][1] };
  }

  function isFastWeekday(wd) { return wd === 3 || wd === 5; }

  /* ---------- Seasons (fasting periods) ---------- */
  function seasonsForYear(gy) {
    var list = [];
    var p = pascha(gy);
    list.push({ key: "ninevites", kind: "fast", title: "Fast of Nineveh", am: "ጾመ ነነዌ", start: addDays(p, -69), end: addDays(p, -67), desc: "Three days of repentance before Great Lent.", img: IMG.fast });
    list.push({ key: "lent", kind: "fast", title: "Great Lent", am: "ዐቢይ ጾም", start: addDays(p, -55), end: addDays(p, -1), desc: "Fifty-five days of fasting and prayer before Fasika.", img: IMG.lent });
    var apostlesEnd = fromEthiopic(toEthiopic(utc(gy, 7, 1)).year, 11, 4);
    list.push({ key: "apostles", kind: "fast", title: "Fast of the Apostles", am: "ጾመ ሐዋርያት", start: addDays(p, 50), end: apostlesEnd, desc: "From the day after Pentecost until the feast of Peter and Paul.", img: IMG.apostles });
    var aug = toEthiopic(utc(gy, 8, 15)).year;
    list.push({ key: "filseta", kind: "fast", title: "Fast of the Assumption", am: "ጾመ ፍልሰታ", start: fromEthiopic(aug, 12, 1), end: fromEthiopic(aug, 12, 15), desc: "Two weeks of fasting in honour of St. Mary.", img: IMG.mary });
    var nov = toEthiopic(utc(gy, 11, 30)).year;
    list.push({ key: "nebiyat", kind: "fast", title: "Fast of the Prophets", am: "ጾመ ነቢያት", start: fromEthiopic(nov, 3, 15), end: utc(gy + 1, 1, 6), desc: "The fast of the prophets, kept before Genna.", img: IMG.fast });
    var prevNov = toEthiopic(utc(gy - 1, 11, 30)).year;
    list.push({ key: "nebiyat", kind: "fast", title: "Fast of the Prophets", am: "ጾመ ነቢያት", start: fromEthiopic(prevNov, 3, 15), end: utc(gy, 1, 6), desc: "The fast of the prophets, kept before Genna.", img: IMG.fast });
    return list;
  }
  function seasonFor(date) {
    var s = seasonsForYear(date.getUTCFullYear());
    for (var i = 0; i < s.length; i++) if (between(date, s[i].start, s[i].end)) return s[i];
    return null;
  }

  /* ---------- Fixed feasts by Ethiopian month/day ---------- */
  var FIXED = [
    { m: 1, d: 1, key: "newyear", title: "Ethiopian New Year", am: "እንቁጣጣሽ", img: "newyear", pr: 96, desc: "Enkutatash, the first day of Meskerem and of the new year." },
    { m: 1, d: 17, key: "meskel", title: "Meskel", am: "መስቀል", img: "meskel", pr: 100, desc: "The Finding of the True Cross, celebrated with the Demera." },
    { m: 2, d: 5, key: "abo", title: "Annual Feast of Abune Gebre Menfes Kidus", am: "ዓመታዊ በዓል · አቡነ ገብረ መንፈስ ቅዱስ", img: "abo", pr: 98, abo: true, desc: "The annual feast of our patron saint on Tikimt 5." },
    { m: 5, d: 10, key: "ketera", title: "Ketera", am: "ከተራ", img: "timket", pr: 92, desc: "The eve of Timket, when the tabot is carried in procession." },
    { m: 5, d: 11, key: "timket", title: "Timket", am: "ጥምቀት", img: "timket", pr: 104, desc: "The Baptism of our Lord in the Jordan, the feast of Epiphany." },
    { m: 6, d: 16, key: "kidanemihret", title: "Kidane Mihret", am: "ኪዳነ ምሕረት", img: "mary", pr: 94, desc: "The Covenant of Mercy, a major feast of St. Mary." },
    { m: 7, d: 5, key: "abo", title: "Annual Feast of Abune Gebre Menfes Kidus", am: "ዓመታዊ በዓል · አቡነ ገብረ መንፈስ ቅዱስ", img: "abo", pr: 98, abo: true, desc: "The annual feast of our patron saint on Megabit 5." },
    { m: 11, d: 5, key: "petros", title: "Feast of Peter and Paul", am: "ጴጥሮስ ወጳውሎስ", img: "apostles", pr: 95, abo: true, desc: "The annual feast of the holy apostles on Hamle 5." },
    { m: 12, d: 13, key: "debretabor", title: "Debre Tabor", am: "ደብረ ታቦር", img: "mary", pr: 90, desc: "The Transfiguration of our Lord (Buhe)." },
    { m: 12, d: 16, key: "filseta", title: "Filseta", am: "ፍልሰታ", img: "mary", pr: 96, desc: "The Assumption of St. Mary, at the end of her two-week fast." }
  ];

  function feastTimes(f, wd) {
    if (f.abo) return "Mahlet 12:00 AM – 6:00 AM · Divine Liturgy " + (isFastWeekday(wd) ? "11:45 AM – 2:30 PM" : "6:00 AM – 10:00 AM");
    if (f.key === "genna") return "Night vigil 8:30 PM – 2:30 AM";
    return "";
  }

  /* ---------- Everything that happens on one day ---------- */
  function eventsFor(date) {
    var events = [];
    var wd = date.getUTCDay();
    var eth = toEthiopic(date);
    var gy = date.getUTCFullYear();
    var p = pascha(gy);
    var push = function (e) { e.img = e.img || IMG[e.imgKey] || IMG.quiet; events.push(e); };

    // Movable feasts around Pascha
    var movable = [
      { off: -7, key: "hosanna", title: "Hosanna (Palm Sunday)", am: "ሆሣዕና", kind: "feast", pr: 110, imgKey: "palm", time: "Mahlet 1:00 AM · Divine Liturgy 5:00 AM – 11:00 AM", desc: "Our Lord's entry into Jerusalem." },
      { off: -3, key: "holythursday", title: "Holy Thursday", am: "ጸሎተ ሐሙስ", kind: "feast", pr: 105, imgKey: "holyweek", time: "Foot washing 9:00 – 10:00 AM · Divine Liturgy 11:45 AM – 2:30 PM", desc: "The Last Supper and the washing of the feet." },
      { off: -2, key: "siklet", title: "Good Friday", am: "ስቅለት", kind: "feast", pr: 105, imgKey: "holyweek", time: "6:00 AM – 6:30 PM", desc: "The Crucifixion of our Lord." },
      { off: -1, key: "holysaturday", title: "Holy Saturday", am: "ቅዳም ሥዑር", kind: "feast", pr: 102, imgKey: "holyweek", time: "Open for prayer", desc: "Vigil and preparation for Fasika." },
      { off: 0, key: "fasika", title: "Fasika (Resurrection)", am: "ትንሣኤ", kind: "feast", pr: 120, imgKey: "pascha", time: "Mahlet & Divine Liturgy 7:00 PM – 2:30 AM", desc: "The Resurrection of our Lord." },
      { off: 39, key: "erget", title: "Ascension", am: "ዕርገት", kind: "feast", pr: 100, imgKey: "pascha", time: "Mahlet & Divine Liturgy", desc: "The Ascension of our Lord." },
      { off: 49, key: "paraklitos", title: "Pentecost", am: "ጰራቅሊጦስ", kind: "feast", pr: 100, imgKey: "pascha", time: "Mahlet 2:00 AM · Divine Liturgy 5:00 AM – 11:00 AM", desc: "The descent of the Holy Spirit." }
    ];
    movable.forEach(function (m) { if (sameDay(date, addDays(p, m.off))) push(Object.assign({}, m)); });

    // Lenten Sundays (named) — Zewerede is the Sunday before Lent begins
    var LENT_SUNDAYS = [["ዘወረደ", "Zewerede"], ["ቅድስት", "Kidist"], ["ምኩራብ", "Mukrab"], ["መጻጉዕ", "Metsagu"], ["ደብረ ዘይት", "Debre Zeit"], ["ገብርኄር", "Gebre Her"], ["ኒቆዲሞስ", "Nicodemus"]];
    for (var i = 0; i < LENT_SUNDAYS.length; i++) {
      if (sameDay(date, addDays(p, -56 + i * 7))) {
        push({ key: "lent-sunday", title: "Lenten Sunday: " + LENT_SUNDAYS[i][1], am: LENT_SUNDAYS[i][0], kind: "lent", pr: 60, imgKey: "lent", time: "Seatat 2:00 AM – 6:00 AM · Divine Liturgy 5:00 AM – 11:00 AM", desc: "Great Lent Sunday." });
      }
    }

    // Genna is always January 7 between 1900 and 2099
    if (date.getUTCMonth() === 0 && date.getUTCDate() === 7) {
      push({ key: "genna", title: "Genna (Nativity)", am: "ልደት", kind: "feast", pr: 115, imgKey: "genna", time: "Night vigil 8:30 PM – 2:30 AM", desc: "The Nativity of our Lord. The vigil begins the evening before." });
    }

    // The Genna vigil begins the evening before (January 6)
    if (date.getUTCMonth() === 0 && date.getUTCDate() === 6) {
      push({ key: "genna-eve", title: "Genna vigil", am: "የገና ዋዜማ", kind: "feast", pr: 89, imgKey: "genna", time: "8:30 PM – 2:30 AM", desc: "The all-night vigil for Genna begins this evening." });
    }

    // Fixed feasts
    FIXED.forEach(function (f) {
      if (eth.month === f.m && eth.day === f.d) {
        push({ key: f.key, title: f.title, am: f.am, kind: "feast", pr: f.pr, imgKey: f.img, time: feastTimes(f, wd), desc: f.desc });
      }
    });

    // Great Lent weekday liturgy and supplication prayer
    var lentStart = addDays(p, -55), lentWeekdayEnd = addDays(p, -9);
    if (between(date, lentStart, lentWeekdayEnd) && wd >= 1 && wd <= 5) {
      push({ key: "lent-liturgy", title: "Great Lent weekday Liturgy", am: "የጾም ቅዳሴ", kind: "lent", pr: 50, imgKey: "lent", time: "6:00 AM – 8:30 AM", desc: "Weekday Divine Liturgy during Great Lent." });
      if (date.getTime() >= addDays(lentStart, 7).getTime()) {
        push({ key: "mihlela", title: "Supplication prayer", am: "ጸሎተ ምሕላ", kind: "lent", pr: 49, imgKey: "lent", time: "6:00 PM – 7:30 PM", desc: "Evening prayer during Great Lent." });
      }
    }

    // Weekly services
    if (WEEKLY[wd]) {
      var w = WEEKLY[wd];
      push({ key: w.key, title: w.title, am: w.am, kind: "weekly", pr: 10, imgKey: w.key, time: w.time, desc: w.desc });
    }

    // Monthly commemorations (5th, 12th, 21st, 29th) unless an annual feast already covers the day
    if (MONTHLY_DAYS.indexOf(eth.day) !== -1 && !events.some(function (e) { return e.kind === "feast" && e.pr >= 95; })) {
      push({
        key: "monthly-" + eth.day, title: "Monthly commemoration: " + MONTHLY_NAMES[eth.day], short: "Monthly Liturgy (" + MONTHLY_NAMES[eth.day] + ")", am: MONTHLY_AM[eth.day],
        kind: "monthly", pr: eth.day === 5 ? 80 : 30, imgKey: eth.day === 5 ? "abo" : "monthly",
        time: isFastWeekday(wd) ? "11:45 AM – 2:30 PM" : "6:00 AM – 9:30 AM",
        desc: "Observed every Ethiopian month on ፭, ፲፪, ፳፩ and ፳፱."
      });
    }

    events.sort(function (a, b) { return b.pr - a.pr; });
    return { date: date, ethiopian: eth, events: events, season: seasonFor(date) };
  }

  /* ---------- Upcoming major feasts and fast seasons ---------- */
  function upcoming(from, opts) {
    opts = opts || {};
    var limit = opts.limit || 3, horizon = opts.days || 240, minPr = opts.minPriority || 90;
    var out = [];
    var cur = seasonFor(from);
    if (cur && opts.includeCurrentSeason !== false) out.push({ date: cur.start, end: cur.end, current: true, ethiopian: toEthiopic(cur.end), event: cur });
    var seen = {};
    if (cur) seen[cur.key + ymd(cur.start)] = true;
    for (var i = 0; i <= horizon && out.length < limit; i++) {
      var d = addDays(from, i);
      var info = eventsFor(d);
      var s = info.season;
      if (s && sameDay(s.start, d) && !seen[s.key + ymd(s.start)] && out.length < limit) {
        seen[s.key + ymd(s.start)] = true;
        out.push({ date: d, end: s.end, ethiopian: info.ethiopian, event: s });
      }
      info.events.forEach(function (e) {
        if (out.length < limit && e.kind === "feast" && e.pr >= minPr) out.push({ date: d, ethiopian: info.ethiopian, event: e });
      });
    }
    return out.slice(0, limit);
  }

  /* ---------- The next service from a moment in Atlanta ---------- */
  function nextService(now) {
    var lp = localParts(now);
    for (var i = 0; i < 14; i++) {
      var d = addDays(lp.date, i);
      var info = eventsFor(d);
      var wd = d.getUTCDay();
      var slots = [];
      if (WEEKLY[wd]) slots.push({ title: WEEKLY[wd].title, short: WEEKLY[wd].short, start: WEEKLY[wd].start, end: WEEKLY[wd].end, label: WEEKLY[wd].time });
      info.events.forEach(function (e) {
        if (e.kind === "monthly") {
          var fast = isFastWeekday(wd);
          slots.push({ title: e.title, short: e.short, start: fast ? 705 : 360, end: fast ? 870 : 570, label: e.time });
        }
      });
      slots.sort(function (a, b) { return a.start - b.start; });
      for (var s = 0; s < slots.length; s++) {
        var slot = slots[s];
        if (i === 0 && lp.minutes >= slot.end) continue;
        return { date: d, dayOffset: i, now: i === 0 && lp.minutes >= slot.start, title: slot.title, short: slot.short || slot.title, time: slot.label, ethiopian: info.ethiopian };
      }
    }
    return null;
  }

  function relDay(offset, date) {
    if (offset === 0) return "Today";
    if (offset === 1) return "Tomorrow";
    if (offset < 7) return WEEKDAYS[date.getUTCDay()];
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
  }

  global.ATLABO_CAL = {
    geez: geez, toEthiopic: toEthiopic, fromEthiopic: fromEthiopic, pascha: pascha,
    eventsFor: eventsFor, seasonFor: seasonFor, commemoration: commemoration, upcoming: upcoming, nextService: nextService,
    today: function () { return localParts().date; }, addDays: addDays, sameDay: sameDay, ymd: ymd, utc: utc,
    relDay: relDay, MONTHS_AM: MONTHS_AM, MONTHS_EN: MONTHS_EN, WEEKDAYS: WEEKDAYS, IMG: IMG
  };
})(window);
