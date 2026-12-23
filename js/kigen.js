// 期限のある文を、日本の日付で出し入れする。data-made="2027-01-17"：その日まで出す／data-kara="2027-04-01"：その日から出す
{
  const kyou = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date()); // 例 2026-12-23
  for (const e of document.querySelectorAll('[data-made]')) e.hidden = kyou > e.dataset.made;
  for (const e of document.querySelectorAll('[data-kara]')) e.hidden = kyou < e.dataset.kara;
}
