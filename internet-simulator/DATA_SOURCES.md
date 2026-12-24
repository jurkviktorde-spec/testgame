# Источники данных

Игра это симуляция. Настоящие здесь названия, города, координаты, владельцы и годы. Число серверов, мощность, нагрузка, трафик отдельных объектов, точные трассы кабелей и все аварии рассчитаны или придуманы игрой и помечены словом «оценка».

Данные собраны в декабре 2026 года скриптами из `tools/data`.

## Карта и люди
| Что | Источник | Лицензия |
|---|---|---|
| Границы, берег, города | [Natural Earth](https://www.naturalearthdata.com/) | общественное достояние |
| Координаты городов | [GeoNames](https://www.geonames.org/) (npm `cities.json`) | CC BY 4.0 |
| Земля днём и ночью, рельеф, облака | NASA Blue Marble и Black Marble (копии из npm `three-globe`) | общественное достояние |
| Доля людей с интернетом | данные МСЭ по [списку в Википедии](https://en.wikipedia.org/wiki/List_of_countries_by_number_of_Internet_users) | CC BY-SA 4.0 |
| Население | Natural Earth, приведено к 8,15 млрд человек | общественное достояние, **оценка** |
| Часовые пояса городов | [база tz](https://www.iana.org/time-zones), файл zone.tab | общественное достояние |
| Русские названия стран | npm `i18n-iso-countries` | MIT |

## Сеть
| Что | Источник | Лицензия |
|---|---|---|
| Точки обмена трафиком | выгрузка PeeringDB из npm `@worldwideview/wwv-plugin-internet-exchanges` (сборка 21.08.2026). Взяты только названия и страны. Координаты в выгрузке сдвинуты до 100 км, поэтому стоят координаты города | CC BY-SA 4.0 |
| Регионы Azure, Google Cloud, AWS, Oracle, Alibaba, OVHcloud, Hetzner | документация компаний | открытые факты |
| Дата-центры Google | [datacenters.google](https://datacenters.google/locations/) | открытые факты |
| Дата-центры Meta | список redact.dev, май 2026 | открытые факты |
| Корневые DNS-серверы, их адреса и операторы | [IANA](https://www.iana.org/domains/root/servers), площадки из файлов root-servers.org | открытые факты |
| Подводные кабели | [список в Википедии](https://en.wikipedia.org/wiki/List_of_international_submarine_communications_cables), сайты владельцев | CC BY-SA 4.0 |
| Годы, длины, ёмкость и точки выхода кабелей на берег | сводка по открытым сведениям о кабелях, без сверки каждого числа | **оценка** |
| Спутниковые группировки | открытые сведения операторов, число спутников округлено | **оценка** |
| Узлы Cloudflare, Akamai, Fastly | города присутствия; показана только часть сети | **оценка** |

## Трафик и нагрузка
| Число в игре | На чём основано |
|---|---|
| Около 9 ЗБ в год на весь мир | [МСЭ, Facts and Figures 2026](https://www.itu.int/itu-d/reports/statistics/2026/10/13/ff26-internet-traffic/): 7,5 ЗБ в фиксированных и 1,7 ЗБ в мобильных сетях |
| Пик DE-CIX Frankfurt около 18–20 Тбит/с | [DE-CIX](https://www.de-cix.net/en/about-de-cix/media/press-releases/world-cup-drives-global-de-cix-internet-traffic-to-a-new-record-high): 19,6 Тбит/с во Франкфурте 07.07.2026 |
| Пик AMS-IX около 15 Тбит/с | [Techzine](https://www.techzine.com/news/infrastructure/140570/dutch-internet-exchange-sets-new-record-15-tbit-s-peak-traffic/) |
| Пик вечером, минимум под утро | суточные графики бирж; форма кривой по сервисам **оценка** |
| 1 Мбит/с на человека онлайн, 62 % из CDN, загрузка серверов 52–78 % в пик | **оценка**, подобрана под числа выше |

## Сроки ремонта и стройки
| Что | Срок в игре | На чём основано |
|---|---|---|
| Подводный кабель | 1–4 недели, сложные дольше | [МСЭ](https://www.itu.int/en/mediacentre/backgrounders/Pages/submarine-cable-resilience.aspx), [TeleGeography](https://resources.telegeography.com/submarine-cable-maintenance-data) (около 200 повреждений в год), [Gulf News](https://gulfnews.com/technology/red-sea-cable-chaos-subsea-cable-repairs-are-not-an-easy-fix-1.500290675) (10–20 дней), [TechCentral](https://techcentral.co.za/the-lone-ship-guarding-africas-internet/283717/) (в среднем 22,7 дня) |
| Маршруты (BGP) и DNS | 0,5–8 ч | [ThousandEyes о сбое Facebook 2021 года](https://www.thousandeyes.com/blog/facebook-outage-analysis) (около 7 часов) |
| Обновление ПО | 0,5–6 ч | [Network World, крупные сбои 2021 года](https://www.networkworld.com/article/3648352/top-10-outages-of-2021.html) |
| Пожар | дни и месяцы | [OVHcloud, пожар в Страсбурге](https://corporate.ovhcloud.com/es/newsroom/news/informations-site-strasbourg/) |
| Новый кабель | 2–4 года | [TechCentral](https://techcentral.co.za/what-it-takes-to-build-a-subsea-cable/185896/) |
| Новый дата-центр | 1–3 года | [Epoch AI](https://epoch.ai/data-insights/data-centers-buildout-speeds) |
| Перезапуск, диски, сертификат, DDoS, охлаждение, питание, наземный кабель, наводнение | как в задании | диапазоны из задания Viktor, отдельный источник не найден, **оценка** |

## Проверка названий и координат
- 22.12.2026 координаты всех городов игры сверены с Natural Earth 1:10m, источником, который для городов не использовался. По названию нашлись 500 из 681 города. У 498 расхождение не больше 25 км, медиана 1,3 км. Ещё два (Куинси в штате Вашингтон и Бриджпорт в Алабаме) стоят верно: у Natural Earth под этими именами другие города.
- Сверка нашла ошибку: точки обмена в 12 городах стояли в городах-тёзках или были сдвинуты на 25–100 км (Даллас, Денвер, Миннеаполис, Ашберн, Санкт-Петербург, Киев, Копенгаген, Белград, Сидней, Лиссабон, Эдинбург, Майами). Исправлено.

## Сайты и приложения (собрано 23.12.2026)
Файл `src/data/apps.ts`. У сервисов с пометкой `est` точных открытых данных о серверах нет, места это правдоподобная оценка, и игра пишет об этом на экране сайта. Аудитория округлена.

| Что | Источник |
|---|---|
| Snapchat, Reddit, Slack, Amazon, Roblox, Duolingo, PlayStation, Signal, Zoom, Clash Royale, Fortnite, Canva зависят от AWS us-east-1 | [сбой AWS 20.10.2025](https://www.aol.com/internet-down-aws-amazon-snapchat-fortnite-outage-today-095306388.html) |
| Spotify, Discord, Snapchat на Google Cloud | [сбой Google Cloud 12.06.2025](https://techcrunch.com/2025/06/12/google-cloud-outage-brings-down-a-lot-of-the-internet/) |
| X, ChatGPT, Uber, League of Legends, Canva, Claude за Cloudflare | [сбой Cloudflare 18.11.2025](https://www.pcworld.com/article/2976097/) |
| BBC, GitHub, PayPal, Reddit, Spotify, Twitch, Vimeo, NYT раздаёт Fastly | [сбой Fastly, июнь 2021](https://securityaffairs.com/118732/) |
| Outlook, Teams, Xbox, Minecraft на инфраструктуре Microsoft | [сбой Azure 29.10.2025](https://www.techrepublic.com/article/news-microsoft-azure-outage/) |
| ChatGPT: Microsoft, Oracle, CoreWeave, Google Cloud, AWS, раздача Cloudflare | [OpenAI, список подрядчиков](https://openai.com/policies/sub-processor-list/) |
| Zoom: AWS, Google Cloud, Oracle, Cloudflare | [Zoom, список подрядчиков](https://www.zoom.com/en/trust/subprocessors/) |
| Telegram: Майами, Амстердам, Сингапур | [документация Pyrogram](https://docs.pyrogram.org/faq/what-are-the-ip-addresses-of-telegram-data-centers) |
| Wikipedia: Ашберн, Кэрролтон, кэши в других городах | [Wikimedia servers](https://meta.wikimedia.org/wiki/Wikimedia_servers) |
| Netflix: фильмы на своих серверах у провайдеров, управление в AWS | [Open Connect](https://en.wikipedia.org/wiki/Open_Connect) |
| TikTok: Oracle в США, дата-центры в Европе | [Data Center Dynamics](https://www.datacenterdynamics.com/en/company/TikTok/) |
| Аудитория YouTube, TikTok, Facebook, Instagram | [DataReportal](https://datareportal.com/social-media-users) |

Время открытия, доля ошибок, жалобы, число людей онлайн и устойчивость сервисов посчитаны моделью игры, это не данные компаний.

## Провайдер: карта и операторы (1.3.0)

| Что | Откуда | Лицензия |
|---|---|---|
| Дороги, вода, названия городов | [Overture Maps](https://overturemaps.org), выпуск 2026-12-16, на основе OpenStreetMap | ODbL, © участники OpenStreetMap |
| Береговая линия | [osmdata.openstreetmap.de](https://osmdata.openstreetmap.de) | ODbL, © участники OpenStreetMap |
| Границы, регионы, реки | [Natural Earth](https://www.naturalearthdata.com) | общественное достояние |
| Население | [Kontur Population](https://data.humdata.org/organization/kontur) | CC BY 4.0 |
| Рельеф и высоты | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (SRTM, GMTED и другие) | по источникам, указание авторства |
| Курсы валют | [currency-api](https://github.com/fawazahmed0/exchange-api), 24.12.2026 | CC0 |

Операторы, доли, абоненты и цены лежат в `tools/data/mobile.txt`, `fixed.txt`, `prices.txt`, `broadband.txt`. Числа округлены, оценки помечены. Сверка с регуляторами и отчётами:

| Страна | Рынок | Что сверено | Дата данных | Источник |
|---|---|---|---|---|
| DE | мобильная связь | SIM: Telekom 78,7 млн, Vodafone 101,8 млн, O2 35,4 млн, 1&1 15,0 млн (вместе с устройствами) | 09.2026 | Bundesnetzagentur |
| DE | дом | 38,8 млн линий: Telekom около 39 %, DSL 22,7 млн, кабель 8,5 млн, оптика 6,4 млн | 2025 | Bundesnetzagentur, Jahresbericht 2025 |
| IT | дом | TIM 32,6 %, Fastweb + Vodafone 28,7 %, WindTre 14,7 %, Sky 4,7 %, Eolo 3,6 %, Iliad 2,8 %, Tiscali 2,6 % | 03.2026 | AGCOM (через MondoMobileWeb) |
| IN | мобильная связь | Jio 39,3 %, Airtel 38,1 %, Vi 15,4 %, BSNL 7,3 % | 10.2026 | TRAI |
| IN | дом | 49,3 млн проводных: Jio 15,0, Airtel 11,7, BSNL 4,6, ACT 2,5, Kerala Vision 1,6 | 10.2026 | TRAI |
| BR | дом | 57,1 млн: Claro 12,1, Vivo 8,7, Nio 3,3, Brisanet 1,6 и другие | 10.2026 | Anatel (через Teletime) |
| US | дом | Charter с Cox 34,3 млн, Comcast 28,3 млн, AT&T 16,3 млн | 09.2026 | отчёты компаний (через TelecomLead) |
| NL | дом | KPN 35-40 %, VodafoneZiggo 35-40 %, Odido 10-15 %, Delta 5-10 % | 06.2026 | ACM Telecommonitor |
| NL | мобильная связь | KPN 25-30 %, Odido 25-30 %, VodafoneZiggo 20-25 %, виртуальные 15-20 % | 06.2026 | ACM Telecommonitor |
| AU | дом | Telstra 34,9 %, TPG 17,3 %, Aussie Broadband 14,1 %, Optus 12,4 %, Superloop 8,7 %, Vocus 7,4 % | 09.2026 | ACCC, сеть NBN |
| TR | дом | Türk Telekom 53,6 %, Superonline 15,1 %, Türksat 7,2 %, Vodafone 6,5 %, TurkNet 6,3 % | 09.2025 | BTK |
| TR | мобильная связь | Turkcell 39,4 %, Türk Telekom 31,1 %, Vodafone 29,6 % | 09.2025 | BTK |
| MX | дом | Telmex 12,1 млн, Megacable 5,88 млн, Izzi и Sky 5,88 млн | 03.2026 | CRT (через Expansión) |
| JP | мобильная связь | NTT Docomo 33,0 %, KDDI 26,3 %, SoftBank 19,0 %, Rakuten 3,5 %, виртуальные 18,0 % | 12.2025 | Министерство связи Японии |
| PL | дом | Orange 22,7 %, Play 16,6 %, Vectra 9,9 % | 2024 | UKE |
| PL | мобильная связь | Play 29,8 %, Orange 26,5 % | 2024 | UKE |
| CH | дом | Swisscom 47,2 %, Sunrise 28,0 %, Salt 6,0 %, Quickline 4,5 % | 12.2024 | ComCom |
| CH | мобильная связь | Swisscom 53,1 %, Sunrise 23,6 %, Salt 17,7 % | 12.2024 | ComCom |
| SE | дом | Telia 29,2 %, Tele2 23,4 %, Telenor 14,3 %, Bredband2 12,1 %, Bahnhof 8,5 % | 12.2025 | PTS |
| SE | мобильная связь | Telia 30,3 %, Tele2 25,8 %, Telenor 20,5 %, Tre 19,1 % | 12.2025 | PTS |
| RO | дом | Digi 74 % | 12.2025 | ANCOM (через Romania Insider) |
| RO | мобильная связь | мобильный интернет: Digi чуть больше 35 %, Orange чуть меньше 35 %, Vodafone 21 % | 12.2025 | ANCOM (через Romania Insider) |
| PT | дом | MEO 40,9 %, NOS 33,3 %, Vodafone 21,7 %, DIGI 3,3 % | 12.2025 | ANACOM (через 4gnews) |
| ID | дом | Telkom 66 % | 01.2026 | Kontan |
| NG | мобильная связь | MTN 51,2 %, Airtel 34,6 %, Glo 12,4 %, T2 1,9 % | 05.2026 | NCC (через ThisDay) |
| NG | дом | 352 тысячи: Spectranet 108,5, Starlink 92,0, FibreOne 44,4 | 12.2025 | NCC (через TechCabal) |
| FR | дом | 33,3 млн линий, Free 7,6 млн | 09.2026 | Arcep, iliad |
| FR | мобильная связь | 85,3 млн SIM, Free Mobile 15,9 млн | 09.2026 | Arcep, iliad |
| GB | дом | BT 34,7 %, Virgin Media O2 21,1 %, Sky 18,3 %, Vodafone 5,7 %, местные 12,4 % | 06.2026 | TelecomLead |
| CA | дом | Bell 4,49 млн, Rogers 4,27 млн, Telus 2,76 млн, Vidéotron 1,73 млн, Cogeco 0,90 млн | 12.2024 | Canadian Telecommunications Association |
| CO | дом | Claro 3,48 млн, Tigo 1,82 млн, Movistar 1,60 млн, ETB 0,56 млн | 12.2025 | MinTIC (через Portafolio) |
| KE | дом | Safaricom 36,1 %, Jamii 19,1 %, Wananchi 10,4 %, Ahadi 9,5 %, Poa 8,8 %, Starlink 1,0 % | 06.2026 | Communications Authority of Kenya |
| CL | дом | Movistar 28,1 % | 06.2025 | Subtel |
| ES | дом | 19,8 млн линий; MasOrange, Movistar, Vodafone и DIGI вместе 93,8 % | 03.2026 | CNMC |
| RU | мобильная связь | МегаФон 79,37 млн, t2 48,9 млн | 12.2025 | ComNews |

Покрытие и скорость конкурентов на карте, цены частот, реакции и сбои конкурентов посчитаны игрой.

## Смартфоны (1.4.0, собрано 24.12.2026)
| Что | Источник | Лицензия и точность |
|---|---|---|
| Доли брендов в 42 странах и по частям света | StatCounter Global Stats, `https://gs.statcounter.com/vendor-market-share/mobile/<country>`, сентябрь и ноябрь 2026 | CC BY-SA 3.0. Это доля в просмотре сайтов, а не в продажах. «Неизвестные» распределены по известным брендам |
| США | Counterpoint, поставки за 3-й квартал 2026: Apple 57%, Samsung 25%, Motorola 8%, Google 6% | страница StatCounter не открылась |
| Мировые продажи | Omdia, пресс-релизы за октябрь и ноябрь 2026: 254,7 млн за 3-й квартал, регионы отдельно (omdia.tech.informa.com/pr) | открытые факты, округлено |
| Россия | М.Видео, пересказ hi-tech.mail.ru: 15,2 млн за 37 недель, средняя цена около 25,8 тыс. ₽ | открытые факты |
| Срок замены телефона | Assurant, пересказ TelecomLead: около 4 лет | открытые факты |
| Продажи в остальных странах | Оценка по населению, доходу и числу продаж в регионе | оценка |
| Контуры стран | Natural Earth, проекция Робинсона | общественное достояние |

Скорость обновлений, цена деталей, шанс ошибок и влияние настроек являются оценками игры.
