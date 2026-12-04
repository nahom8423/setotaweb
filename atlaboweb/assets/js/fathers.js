/* ==========================================================================
   Fathers of confession (የንስሐ አባት): who they are and when they can see people.
   Used by confession.html (the list) and father.html?f=<slug> (one father's page).

   To change a father's hours, edit his `hours`: one line per weekly opening,
   `day` 0 = Sunday … 6 = Saturday, times in 24-hour "HH:MM".
   `accepting: false` hides the "become his confession child" form for that father.

   THE HOURS AND LANGUAGES BELOW ARE EXAMPLES until the church confirms them.
   While `sample` is true, both pages say so in plain words. Set it to false when they are real.
   ========================================================================== */
window.ATLABO_FATHERS = {
  sample: true,

  // Where requests go. Until the church has a booking system (for example in the official
  // atlantaabo.org app), leave `endpoint` empty: the visitor's email app opens with the
  // request written out, addressed to the office.
  endpoint: "",
  office: "pr@atlantaabo.org",
  officePhone: "(678) 609-3682",

  slotMinutes: 30,   // length of one appointment
  daysAhead: 21,     // how far ahead people can book

  fathers: [
    {
      slug: "ergeteqal-yilma",
      en: "Kesis Ergeteqal Yilma",
      am: "ቀሲስ ዕርገተቃል ይልማ",
      honorific: "Melake Hiwot",
      honorificAm: "መላከ ሕይወት",
      role: "Administrator of the cathedral",
      photo: "assets/img/clergy-1",
      languages: ["Amharic", "English"],
      accepting: true,
      hours: [
        { day: 3, from: "18:00", to: "20:00" },
        { day: 6, from: "15:00", to: "18:00" }
      ]
    },
    {
      slug: "yaekob",
      en: "Kesis Yaekob",
      am: "ቀሲስ ያዕቆብ",
      honorific: "Megabi Sirat",
      honorificAm: "መጋቢ ሥርዓት",
      role: "Secretary of the parish council",
      photo: "assets/img/clergy-2",
      languages: ["Amharic"],
      accepting: true,
      hours: [
        { day: 2, from: "18:30", to: "20:30" },
        { day: 6, from: "10:00", to: "12:00" }
      ]
    },
    {
      slug: "sami",
      en: "Kesis Sami",
      am: "ቀሲስ ሳሚ",
      honorific: "Liqe Mezemran",
      honorificAm: "ሊቀ መዘምራን",
      role: "Parish council",
      photo: "assets/img/clergy-4",
      languages: ["Amharic", "English"],
      accepting: true,
      hours: [
        { day: 4, from: "18:00", to: "20:00" },
        { day: 0, from: "12:00", to: "14:00" }
      ]
    },
    {
      slug: "yosef-semegn",
      en: "Kesis Yosef Semegn",
      am: "ቀሲስ ዮሴፍ ስመኝ",
      honorific: "",
      honorificAm: "",
      role: "Preaches the English Sunday sermons",
      photo: "",
      initial: "ዮ",
      languages: ["English", "Amharic"],
      accepting: true,
      hours: [
        { day: 1, from: "18:30", to: "20:30" },
        { day: 6, from: "13:00", to: "15:00" }
      ]
    }
  ]
};
