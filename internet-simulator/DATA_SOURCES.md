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

## Вирусы и последствия для жизни (1.5.0, собрано 26.12.2026)
| Что | Источник | Лицензия |
|---|---|---|
| Доход стран, пассажиры самолётов, доля горожан, защищённые серверы, счета в банке, больничные койки | [Всемирный банк, WDI](https://data.worldbank.org/): NY.GDP.MKTP.CD, IS.AIR.PSGR, SP.URB.TOTL.IN.ZS, IT.NET.SECR, FX.OWN.TOTL.ZS, SH.MED.BEDS.ZS | CC BY 4.0 |
| Доход Тайваня | МВФ | открытый факт |
| Оплаты картой в мире, 2024: 772,73 млрд | [Nilson Report](https://nilsonreport.com/articles/global-network-card-results-worldwide-2024/) | открытый факт |
| Рейсы в день, около 105 тыс. | [AeroCorner](https://aerocorner.com/blog/how-many-flights-a-day-in-the-world/) | открытый факт, округлено |
| WannaCry | [статья о WannaCry](https://www.wikiwand.com/en/WannaCry) | CC BY-SA 4.0 |
| ILOVEYOU, Conficker, ущерб Code Red и Slammer | [NordVPN](https://nordvpn.com/blog/worst-computer-viruses/) | открытые факты, ущерб это **оценка** |
| Скорость Code Red и Slammer | [лекции Беркли](https://inst.eecs.berkeley.edu/~cs161/sp10/slides/4.14.worms.pdf) | открытые факты |
| Сбой CrowdStrike | [Википедия](https://en.wikipedia.org/wiki/2024_CrowdStrike-related_IT_outages) | CC BY-SA 4.0 |

Для 25 маленьких территорий данных нет, они заполнены **оценкой** по соседям. Доли сфер жизни, их запасы и зависимости, число устройств по видам, скорости вирусов и цены ремонта являются **оценкой игры**.
