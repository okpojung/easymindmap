// Actual Unicode text, rather than images or HTML entities.
export const SPECIAL_CHARACTERS = {
  punctuation: '‐–—―‘’“”„‚‹›«»「」『』〈〉《》【】〔〕〖〗…‥·•※†‡‰。、¿¡',
  symbols: '★☆●○◎◉◆◇■□▪▫▲△▼▽▶▷◀◁✓✔✕✖☐☑☒→←↑↓↔↕⇒⇔↗↘♥♡♠♣♦♩♪♫♬©®™§¶№',
  currency: '₩￦$＄¢￠£￡¥￥€₠₽₹₿฿₱₫₪₺₴₦₡ªºæÆœŒßẞðÐþÞøØåÅ',
  units: '℃℉KÅ㎜㎝㎞㎟㎠㎡㎢㎣㎤㎥㎖㎗㎘㎎㎏㎍㎐㎑㎒㎓㏈㏊㏄㎧㎨㏖㎳㎲㎱㎅㎆㎇°μ',
  circled: '⓪①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳㉑㉒㉓㉔㉕㉖㉗㉘㉙㉚❶❷❸❹❺❻❼❽❾❿ⒶⒷⒸⒹⒺⒻⒼⒽⒾⒿⓐⓑⓒⓓⓔⓕⓖⓗⓘⓙ㉠㉡㉢㉣㉤㉥㉦㉧㉨㉩㉪㉫㉬㉭㉮㉯㉰㉱㉲㉳㉴㉵㉶㉷',
  parenthesized: '⑴⑵⑶⑷⑸⑹⑺⑻⑼⑽⑾⑿⒀⒁⒂⒃⒄⒅⒆⒇⒜⒝⒞⒟⒠⒡⒢⒣⒤⒥⒦⒧⒨⒩⒪⒫⒬⒭⒮⒯⒰⒱⒲⒳⒴⒵㈀㈁㈂㈃㈄㈅㈆㈇㈈㈉㈊㈋㈌㈍㈎㈏㈐㈑㈒㈓㈔㈕㈖㈗㈘㈙㈚㈛',
  greek: 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρσςτυφχψω',
  math: '±∓×÷−∗∙√∛∜∞∑∏∫∬∂∆∇≈≠≡≤≥≪≫∝∴∵∠⊥∥∧∨¬∀∃∈∉∋∅⊂⊃⊆⊇∪∩⊕⊗½⅓⅔¼¾⅛⅜⅝⅞¹²³⁴ⁿ',
} as const;
export type CharacterGroup = keyof typeof SPECIAL_CHARACTERS;
export const CHARACTER_GROUPS = Object.keys(SPECIAL_CHARACTERS) as CharacterGroup[];
export const charactersOf = (group: CharacterGroup) => [...new Set(Array.from(SPECIAL_CHARACTERS[group]))];
