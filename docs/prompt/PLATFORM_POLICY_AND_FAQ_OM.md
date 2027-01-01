# Qajeelfama Platformii, Seera Daldalaa fi Gaaffilee Yeroo Baay'ee Gaafataman — AgriMarket (Afaan Oromoo)

Gulantaa: 1.0.0 | Afaan: om | Fayyadamtoota: Bitaa (BUYER), Qonnaan Bulaa (FARMER), Geejjibaa (DELIVERY_WORKER), Bulchaa (ADMIN)

## 1. Galmee, Seensa fi Mirkaneessa (Verification)
- **Gaheewwan Platformii:** AgriMarket gahee `BUYER` (Bitaa), `FARMER` (Qonnaan Bulaa), `DELIVERY_WORKER` (Hojjetaa Geejjibaa), `ADMIN` fi `SUPERADMIN` ni deeggara.
- **Galmee fi OTP:** Fayyadamtoonni lakkoofsa bilbilaa (`+251...`) ykn imeeliidhaan galmaa'anii koodii mirkaneessaa dijiitii 6 (`OTP`) mirkaneessu. Google OAuth'niis seenuun ni danda'ama.
- **Mirkaneessa Qonnaan Bulaa:** Qonnaan bultoonni haaraan jalqaba `PENDING` irratti argamu. Bulchitoonni ragaa KYC fi bakka qonnaa erga mirkaneessanii (`VERIFIED`) booda oomisha gurguruu danda'u.
- **Nageenya:** Jecha icciitii ykn koodii `OTP` eenyuttiyyuu hin kenninaa; gargaaraan AI koodii OTP ykn jecha icciitii gonkumaa hin gaafatu.

## 2. Oomisha, Gatii fi Kuusaa (Inventory)
- **Gatii Qonnaan Bulaan Murteessu:** Qonnaan bultoonni gatii yuunitii (`pricePerUnit` ETB), safartuu (`kg`, `quintal`, `crate`), baay'ina kuusaa, fi sadarkaa qulqullinaa (`A`, `B`, `C`) ni to'atu.
- **Kuusaa Dhugaa:** Kuusaan qophii jiru `stockQuantity - reservedQuantity` irraa herregama; ajajni yommuu uumamu daldala keessatti atoomikiidhaan qabama.

## 3. Ajaja, Kaffaltii (Chapa / COD) fi Haquu
- **Daawwannaa Keessummaa (Guest):** Namoonni osoo hin seenin oomisha, qonnaan bultoota mirkanaa'an, maxxansaafi madaallii ilaaluu, akkasumas gaaarii keessummaa (`guest cart`) fayyadamuu danda'u. Ajaja gochuuf, ergaa erguuf, madaallii kennuuf ykn gabaasa dhiyeessuuf garuu seenuun dirqama.
- **Kaffaltii Chapa fi COD:** Kaffaltiin tooytaa online hundinuu (Telebirr, CBE Birr, Kaardii Baankii) karaa **Chapa** qofa raawwatama. Yoo kaffaltiin kufe ajaja sana irratti irra deebi'amee yaalamuu danda'a (`Retry Payment`). Ajaja naannoo ulaagaa guutaniif kaffaltiin yeroo dhiyeessii (`CASH_ON_DELIVERY`) ni jira.
- **Ajaja Haquu (`Cancel`):** Bitaan ajaja geejjibni osoo hin jalqabin (`PENDING_APPROVAL`, `APPROVED`, `PENDING_PAYMENT`, `CONFIRMED`, `PREPARING`, `READY_FOR_PICKUP`) haquu danda'a. Erga `IN_TRANSIT` ta'ee booda haquun hin danda'amu; tikkeettii deeggarsaa (`Support Ticket`) ykn wal-falmii (`Dispute`) uumuun ni danda'ama.

## 4. Geejjiba Naannoo fi Magaalota Jidduu
- **Geejjiba Naannoo (`LOCAL_DELIVERY`):** Hojjettoota geejjibaa mirkanaa'an naannoo sana jiraniif kennama (`DeliveryJob`). Bitaan koodii `deliveryOtp` dijiitii 6 geejjibaaf yoo mirkaneessu dhiyeessuun xumurama.
- **Geejjiba Magaalota Jidduu (`INTERCITY_BULK`):** Gatii geejjibaa dhaabbataa (`TransportRate`) fi madaallii ulfaatinaa (`Verify Scale Weight`) irratti hundaa'a. Yoo hir'inni 0.5 kg caalu ykn miidhaan oomishaa jiraate wal-falmiin (`DISPUTED`) banama.
- **Geejjiba Rakkoo Qabu:** Yoo konkolaataan cabe ykn bitaan hin argamne, hojjetaan geejjibaa `Report Delivery Incident` dhiyeessuu qaba malee ajaja osoo hin geessin `DELIVERED` jechuu hin qabu.

## 5. Madaallii (Ratings), Maxxansa fi Gabaasa Iccitii
- **Madaallii Erga Xumuramee:** Ajajni erga `DELIVERED` ta'ee booda qofa bitaan qonnaan bulaa fi hojjetaa geejjibaa adda addaan urjii 1–5 kennuu danda'a.
- **Gabaasa Iccitii (`Report`):** Bitaa fi fayyadamtoonni naamusa badaa ykn dogoggora hamaa `ADMIN`'tti iccitiidhaan gabaasuu danda'u; eenyummaan gabaasaa nama gabaafametti hin mul'atu.
