# Roomtone

[English guide](README.md)

Roomtone — xona akustikasini sinash uchun brauzer ilovasi. Xonani 2D yoki 3D ko‘rinishda oching, karnay va tinglash joyini siljiting hamda ovoz xonada qanday eshitilishini tekshiring. Yuklangan MP3 va WAV fayllari brauzerning o‘zida ochiladi.

## Jonli demo

[Jonli demoni ochish](https://arkhamiteuz.github.io/roomtone/?lang=uz)

[![Roomtone interfeysi](docs/preview.jpg)](https://arkhamiteuz.github.io/roomtone/?lang=uz)

## Ishga tushirish

Loyiha papkasida Node.js 22.12 yoki undan yangi mos versiya bilan quyidagi buyruqlarni bajaring.

```sh
npm ci
npm run dev
```

Vite ko‘rsatgan manzilni oching. Sinovlar uchun `npm test`, statik versiyani yig‘ish uchun `npm run build` buyrug‘ini ishlating.

## Foydalanish

- Til ro‘yxatidan **English** yoki **O‘zbekcha**ni tanlang. Manzilga `?lang=en` yoki `?lang=uz` qo‘shib ham kerakli tilni ochish mumkin.
- **Simple** rejimida xona turini tanlang, karnay va tinglash joyini ko‘chiring hamda **Asl ovoz** bilan **Xonadagi ovoz**ni taqqoslang.
- **Advanced** rejimida devor materiallarini va shift balandligini o‘zgartiring, ovozning qaytish yo‘llarini yoqing hamda batafsil akustik o‘lchovlarni ko‘ring.
- **Xonani yaxshilash** tugmasi aks-sadoni kamaytirish uchun panellarni sinab ko‘radi. Avvalgi holatga qaytish mumkin.

Til yoki rejim o‘zgarganda joriy xona va tanlangan ovoz saqlanadi. Akustik o‘lchovlar xona modeli, materiallar hamda karnay va mikrofon joylashuvi asosida taxmin qilinadi.

## Litsenziya

Loyihaning manba kodi [MIT litsenziyasi](LICENSE) asosida tarqatiladi.
