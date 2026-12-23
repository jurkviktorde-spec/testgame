/**
 * Real services and what they run on. Sources are listed in DATA_SOURCES.md; services marked `est` have no exact public data,
 * their places are plausible estimates and the game says so on their screens.
 *
 * Server lists: "aws:eu-west-1*3 azure:westeurope" = nodes with their share, "google:*" = every node of a provider,
 * "ix:equinix-ashburn" = own servers in a data centre next to that exchange.
 * The order of this list is part of the save format (journal entries refer to positions): only append.
 */
export type Cat = 'video' | 'work' | 'social' | 'search' | 'games' | 'shop'
export const CATS: { id: Cat; name: string }[] = [
  { id: 'video', name: 'Видео и музыка' }, { id: 'work', name: 'Почта и работа' }, { id: 'social', name: 'Общение' },
  { id: 'search', name: 'Поиск, ИИ и знания' }, { id: 'games', name: 'Игры' }, { id: 'shop', name: 'Покупки, деньги и прочее' },
]
export type AppKind = 'video' | 'stream' | 'short' | 'music' | 'mail' | 'chat' | 'social' | 'search' | 'ai' | 'wiki' | 'maps' | 'game' | 'shop' | 'pay' | 'travel' | 'dev' | 'meet' | 'drive' | 'tool' | 'news'
export interface AppDef {
  id: string; name: string; cat: Cat; kind: AppKind
  mau: number /* people a month, millions, rounded */
  core: string /* where the main servers are */; fo: number /* how well other places take over, 0..1 */
  pin?: [string, number] /* one place that everything depends on, and for which share of the work */
  edge?: string /* delivery network */; soft?: number /* share of deliveries that can come from the main servers if the network is down */
  store?: string /* separate storage for files, if any */
  no?: string /* countries where the service does not work even on a quiet day */
  only?: string /* home countries that hold nearly all users */; cont?: string /* continents with most of the users */
  by: string /* on whose infrastructure, in words */; est?: 1
}
const AWS = 'aws:us-east-1*4 aws:us-west-2*3 aws:eu-west-1*3 aws:eu-central-1*2 aws:ap-southeast-1*2 aws:ap-northeast-1*2 aws:ap-south-1*1.5 aws:sa-east-1 aws:ap-southeast-2'
const AWS2 = 'aws:us-east-1*5 aws:us-west-2*3 aws:eu-west-1*2 aws:eu-central-1'
const GAME = 'aws:us-east-1*3 aws:us-east-2*2 aws:us-west-2*2 aws:eu-central-1*3 aws:eu-west-2*2 aws:eu-west-3 aws:me-south-1 aws:ap-northeast-1*2 aws:ap-southeast-1*2 aws:ap-southeast-2 aws:sa-east-1*2'
const GCP = 'gcp:us-central1*4 gcp:us-east1*2 gcp:us-west1*2 gcp:europe-west1*4 gcp:europe-west4*2 gcp:asia-east1*2 gcp:asia-southeast1*2'
const AZ = 'azure:westeurope*3 azure:northeurope*2 azure:germanywestcentral*3 azure:francecentral*2 azure:uksouth*2 azure:swedencentral azure:polandcentral azure:italynorth azure:eastus*3 azure:eastus2*3 azure:centralus*2 azure:southcentralus*2 azure:westus2*2 azure:canadacentral azure:mexicocentral azure:brazilsouth*2 azure:japaneast*2 azure:koreacentral azure:southeastasia*2 azure:eastasia azure:australiaeast*2 azure:centralindia*2 azure:uaenorth azure:southafricanorth microsoft:*0.4'
const ORC = 'oracle:us-ashburn-1*2 oracle:us-phoenix-1*2 oracle:eu-frankfurt-1*2 oracle:uk-london-1 oracle:ap-singapore-1 oracle:ap-tokyo-1 oracle:sa-saopaulo-1 oracle:ap-mumbai-1'
const G = 'google:*', META = 'meta:*', APPLE = 'apple:*', NEAR = 'ix:*', CF = 'cloudflare:*', FA = 'fastly:*', AK = 'akamai:*'
const BIG = 'CN KP', US_OUT = 'CN KP RU', RU_CUT = 'CN KP RU IR'

type Row = Omit<AppDef, 'id' | 'name' | 'cat' | 'kind' | 'mau'>
const a = (id: string, name: string, cat: Cat, kind: AppKind, mau: number, r: Row): AppDef => ({ id, name, cat, kind, mau, ...r })
export const APPS: AppDef[] = [
  a('youtube', 'YouTube', 'video', 'video', 2700, { core: G, fo: 0.75, edge: NEAR, soft: 0.45, no: BIG, by: 'Дата-центры Google, кэш у провайдеров по всему миру' }),
  a('netflix', 'Netflix', 'video', 'video', 700, { core: 'aws:us-east-1*4 aws:us-west-2*3 aws:eu-west-1*3', fo: 0.8, edge: NEAR, soft: 0.1, no: 'CN KP RU SY', by: 'Управление в AWS, фильмы на своих серверах Open Connect у провайдеров' }),
  a('twitch', 'Twitch', 'video', 'stream', 240, { core: AWS2, fo: 0.35, pin: ['aws:us-west-2', 0.35], edge: FA, soft: 0.6, no: BIG, by: 'AWS, страницы раздаёт Fastly' }),
  a('spotify', 'Spotify', 'video', 'music', 700, { core: GCP, fo: 0.45, pin: ['gcp:europe-west1', 0.2], edge: FA, soft: 0.3, no: US_OUT, by: 'Google Cloud, музыку раздают Fastly и Akamai' }),
  a('tiktok', 'TikTok', 'video', 'short', 1900, { core: 'oracle:us-ashburn-1*3 oracle:us-phoenix-1*2 ix:equinix-singapore*3 ix:nix1*2 ix:inex-lan1*2', fo: 0.35, edge: AK, soft: 0.35, no: 'CN KP IN', by: 'Oracle Cloud в США, свои дата-центры в Норвегии, Ирландии и Сингапуре, раздача через Akamai', est: 1 }),
  a('disney', 'Disney+', 'video', 'video', 180, { core: AWS2, fo: 0.4, pin: ['aws:us-east-1', 0.3], edge: AK, soft: 0.15, no: 'CN KP RU IR SY', by: 'AWS, видео раздают Akamai и другие сети', est: 1 }),
  a('prime', 'Prime Video', 'video', 'video', 300, { core: AWS, fo: 0.45, pin: ['aws:us-east-1', 0.3], edge: AK, soft: 0.5, no: US_OUT, by: 'AWS, раздача CloudFront и Akamai', est: 1 }),
  a('applemusic', 'Apple Music', 'video', 'music', 110, { core: APPLE, fo: 0.6, edge: AK, soft: 0.4, no: 'KP', by: 'Дата-центры Apple, раздача через Akamai', est: 1 }),
  a('soundcloud', 'SoundCloud', 'video', 'music', 130, { core: 'aws:eu-central-1*3 aws:us-east-1', fo: 0.2, edge: FA, soft: 0.2, no: US_OUT, by: 'AWS во Франкфурте, раздача Fastly', est: 1 }),
  a('deezer', 'Deezer', 'video', 'music', 16, { core: 'ix:france-ix-paris*3 ix:equinix-paris', fo: 0.3, edge: FA, soft: 0.2, no: US_OUT, cont: 'EU SA', by: 'Свои серверы в Париже, раздача через CDN', est: 1 }),
  a('vimeo', 'Vimeo', 'video', 'video', 100, { core: GCP, fo: 0.4, edge: FA, soft: 0.1, no: BIG, by: 'Google Cloud, видео раздаёт Fastly' }),

  a('outlook', 'Outlook', 'work', 'mail', 500, { core: AZ, fo: 0.4, no: 'KP', by: 'Дата-центры Microsoft и Azure' }),
  a('gmail', 'Gmail', 'work', 'mail', 1800, { core: G, fo: 0.7, edge: NEAR, soft: 0.9, no: BIG, by: 'Дата-центры Google' }),
  a('teams', 'Microsoft Teams', 'work', 'meet', 320, { core: AZ, fo: 0.4, no: 'KP', by: 'Дата-центры Microsoft и Azure' }),
  a('zoom', 'Zoom', 'work', 'meet', 300, { core: ORC + ' aws:us-east-1*2 aws:eu-central-1*2 aws:ap-southeast-1 aws:sa-east-1', fo: 0.6, edge: CF, soft: 0.8, no: BIG, by: 'Oracle Cloud и AWS, сайт за Cloudflare' }),
  a('drive', 'Google Drive', 'work', 'drive', 2000, { core: G, fo: 0.65, edge: NEAR, soft: 0.9, no: BIG, by: 'Дата-центры Google' }),
  a('meet', 'Google Meet', 'work', 'meet', 300, { core: G, fo: 0.7, no: BIG, by: 'Дата-центры Google' }),
  a('onedrive', 'OneDrive', 'work', 'drive', 400, { core: AZ, fo: 0.4, no: 'KP', by: 'Дата-центры Microsoft и Azure' }),
  a('icloud', 'iCloud', 'work', 'drive', 1000, { core: APPLE, fo: 0.55, edge: AK, soft: 0.6, store: 'gcp:us-central1*2 gcp:europe-west1 aws:us-east-1 aws:us-west-2', no: 'KP', by: 'Дата-центры Apple, часть файлов в Google Cloud и AWS', est: 1 }),
  a('slack', 'Slack', 'work', 'chat', 65, { core: 'aws:us-east-1*6 aws:eu-central-1 aws:ap-southeast-2', fo: 0.15, pin: ['aws:us-east-1', 0.4], no: US_OUT, by: 'AWS, главный регион в Вирджинии' }),
  a('dropbox', 'Dropbox', 'work', 'drive', 200, { core: 'ix:equinix-ashburn*2 ix:equinix-dallas*2 ix:equinix-san-jose*2', fo: 0.6, edge: CF, soft: 0.7, no: BIG, by: 'Свои дата-центры в США', est: 1 }),
  a('notion', 'Notion', 'work', 'tool', 100, { core: 'aws:us-west-2*4 aws:us-east-1', fo: 0.15, edge: CF, soft: 0, no: US_OUT, by: 'AWS, вход через Cloudflare', est: 1 }),
  a('canva', 'Canva', 'work', 'tool', 240, { core: 'aws:us-east-1*4 aws:us-west-2', fo: 0.2, edge: CF, soft: 0, no: US_OUT, by: 'AWS, вход через Cloudflare' }),
  a('figma', 'Figma', 'work', 'tool', 15, { core: 'aws:us-west-2*4 aws:us-east-1', fo: 0.15, edge: CF, soft: 0.2, no: BIG, by: 'AWS', est: 1 }),
  a('trello', 'Trello', 'work', 'tool', 50, { core: 'aws:us-east-1*4 aws:us-west-2*2 aws:eu-west-1', fo: 0.3, edge: CF, soft: 0.5, no: BIG, by: 'AWS (компания Atlassian)', est: 1 }),

  a('whatsapp', 'WhatsApp', 'social', 'chat', 3000, { core: META, fo: 0.7, no: BIG, by: 'Дата-центры Meta' }),
  a('telegram', 'Telegram', 'social', 'chat', 1000, { core: 'ix:ams-ix*4 ix:equinix-miami*2 ix:equinix-singapore*3', fo: 0.1, no: BIG, by: 'Свои серверы в Амстердаме, Майами и Сингапуре' }),
  a('instagram', 'Instagram', 'social', 'social', 2000, { core: META, fo: 0.7, edge: NEAR, soft: 0.55, no: RU_CUT, by: 'Дата-центры Meta, кэш у провайдеров' }),
  a('facebook', 'Facebook', 'social', 'social', 3000, { core: META, fo: 0.7, edge: NEAR, soft: 0.55, no: RU_CUT, by: 'Дата-центры Meta, кэш у провайдеров' }),
  a('messenger', 'Messenger', 'social', 'chat', 1000, { core: META, fo: 0.7, no: RU_CUT, by: 'Дата-центры Meta' }),
  a('threads', 'Threads', 'social', 'social', 400, { core: META, fo: 0.65, edge: NEAR, soft: 0.55, no: RU_CUT, by: 'Дата-центры Meta' }),
  a('discord', 'Discord', 'social', 'chat', 200, { core: 'gcp:us-east1*5 gcp:us-central1*2 gcp:europe-west4*2 gcp:asia-southeast1', fo: 0.2, pin: ['gcp:us-east1', 0.35], edge: CF, soft: 0, no: US_OUT, by: 'Google Cloud, вход через Cloudflare' }),
  a('reddit', 'Reddit', 'social', 'social', 1100, { core: 'aws:us-east-1*6 aws:us-west-2', fo: 0.15, pin: ['aws:us-east-1', 0.4], edge: FA, soft: 0.05, no: BIG, by: 'AWS в Вирджинии, страницы раздаёт Fastly' }),
  a('snapchat', 'Snapchat', 'social', 'social', 900, { core: 'gcp:us-central1*3 gcp:europe-west1*2 aws:us-east-1*4 aws:eu-west-1 gcp:asia-south1', fo: 0.35, pin: ['aws:us-east-1', 0.3], no: US_OUT, by: 'Google Cloud и AWS' }),
  a('x', 'X (Twitter)', 'social', 'social', 560, { core: 'ix:digital-realty-atlanta*3 ix:equinix-dallas*2 ix:any2west', fo: 0.45, edge: CF, soft: 0, no: RU_CUT, by: 'Свои дата-центры в США, вход через Cloudflare', est: 1 }),
  a('signal', 'Signal', 'social', 'chat', 70, { core: 'aws:us-east-1*4 aws:us-east-2*2 aws:eu-west-1*2', fo: 0.35, pin: ['aws:us-east-1', 0.3], no: RU_CUT, by: 'AWS, частично другие облака' }),
  a('linkedin', 'LinkedIn', 'social', 'social', 400, { core: 'azure:eastus2*2 azure:southcentralus*2 azure:westus2*2 ix:equinix-singapore', fo: 0.55, edge: CF, soft: 0.5, no: US_OUT, by: 'Дата-центры Microsoft и LinkedIn в США', est: 1 }),
  a('pinterest', 'Pinterest', 'social', 'social', 570, { core: 'aws:us-east-1*6 aws:us-west-2', fo: 0.2, edge: FA, soft: 0.2, no: BIG, by: 'AWS, картинки раздают Fastly и Akamai' }),
  a('viber', 'Viber', 'social', 'chat', 250, { core: 'aws:us-east-1*4 aws:eu-west-1*2', fo: 0.3, no: BIG, cont: 'EU AS', by: 'AWS', est: 1 }),
  a('line', 'LINE', 'social', 'chat', 195, { core: 'ix:jpnap-tokyo*3 ix:jpnap-osaka*2', fo: 0.6, no: BIG, only: 'JP TW TH ID', by: 'Свои дата-центры в Японии', est: 1 }),
  a('wechat', 'WeChat', 'social', 'chat', 1380, { core: 'ix:cnix*3 ix:hkix ix:ams-ix*0.3 ix:equinix-singapore*0.4', fo: 0.35, no: 'IN KP', only: 'CN HK MY', by: 'Дата-центры Tencent в Китае', est: 1 }),

  a('google', 'Google', 'search', 'search', 4900, { core: G, fo: 0.85, edge: NEAR, soft: 0.95, no: BIG, by: 'Дата-центры Google' }),
  a('bing', 'Bing', 'search', 'search', 1200, { core: AZ, fo: 0.7, no: 'KP', by: 'Дата-центры Microsoft и Azure' }),
  a('duckduckgo', 'DuckDuckGo', 'search', 'search', 100, { core: 'azure:eastus2*2 azure:westus2 azure:northeurope*2 azure:westeurope azure:southeastasia', fo: 0.55, no: BIG, by: 'Microsoft Azure' }),
  a('wikipedia', 'Wikipedia', 'search', 'wiki', 1700, { core: 'ix:equinix-ashburn*3 ix:equinix-dallas*2', fo: 0.6, edge: 'ix:ams-ix*3 ix:france-ix-marseille*2 ix:any2west*2 ix:equinix-singapore*3 ix:ix.br-são-paulo ix:equinix-ashburn*2 ix:equinix-dallas*2', soft: 0.6, no: BIG, by: 'Свои серверы в Вирджинии и Техасе, кэш в Амстердаме, Марселе, Сингапуре, Сан-Паулу и Калифорнии' }),
  a('chatgpt', 'ChatGPT', 'search', 'ai', 1500, { core: 'azure:eastus2*3 azure:southcentralus*3 azure:westus3*2 azure:swedencentral*2 azure:northcentralus oracle:us-phoenix-1*2 oracle:us-ashburn-1', fo: 0.35, edge: CF, soft: 0, no: US_OUT, by: 'Microsoft Azure, Oracle и другие облака, вход через Cloudflare' }),
  a('claude', 'Claude', 'search', 'ai', 100, { core: 'aws:us-east-1*2 aws:us-east-2*3 aws:us-west-2*2 gcp:us-central1*2 gcp:us-east5*2 gcp:europe-west1', fo: 0.4, edge: CF, soft: 0, no: US_OUT, by: 'AWS и Google Cloud, вход через Cloudflare' }),
  a('gemini', 'Gemini', 'search', 'ai', 700, { core: G + ' gcp:us-central1*3 gcp:europe-west4*2', fo: 0.6, no: US_OUT, by: 'Дата-центры Google' }),
  a('copilot', 'Copilot', 'search', 'ai', 150, { core: 'azure:eastus2*3 azure:swedencentral*2 azure:westus3*2 azure:francecentral azure:japaneast azure:uksouth', fo: 0.4, no: US_OUT, by: 'Microsoft Azure' }),
  a('perplexity', 'Perplexity', 'search', 'ai', 45, { core: 'aws:us-east-1*4 aws:us-west-2', fo: 0.2, edge: CF, soft: 0, no: US_OUT, by: 'AWS, вход через Cloudflare' }),
  a('deepl', 'DeepL', 'search', 'ai', 100, { core: 'ix:ficix-2*3 ix:netnod-stockholm*3 ix:de-cix-frankfurt', fo: 0.5, edge: CF, soft: 0.6, no: BIG, by: 'Свои серверы в Северной Европе', est: 1 }),
  a('maps', 'Google Карты', 'search', 'maps', 2200, { core: G, fo: 0.8, edge: NEAR, soft: 0.8, no: BIG, by: 'Дата-центры Google' }),
  a('duolingo', 'Duolingo', 'search', 'tool', 130, { core: 'aws:us-east-1*6', fo: 0, edge: '', no: BIG, by: 'AWS в Вирджинии' }),
  a('yandex', 'Яндекс', 'search', 'search', 110, { core: 'ix:msk-ix-moscow*5 ix:piter-ix-saint-petersburg ix:ficix-2*0.5', fo: 0.55, no: 'UA KP', only: 'RU BY KZ UZ', by: 'Свои дата-центры в центральной России', est: 1 }),

  a('steam', 'Steam', 'games', 'game', 170, { core: 'ix:six-seattle*4 ix:equinix-ashburn ix:de-cix-frankfurt*2 ix:equinix-singapore', fo: 0.3, edge: AK, soft: 0.5, store: 'ix:six-seattle*2 ix:de-cix-frankfurt*2 ix:ams-ix*2 ix:equinix-chicago ix:equinix-los-angeles ix:jpnap-tokyo ix:equinix-singapore ix:linx-lon1 ix:netnod-stockholm*2 ix:ix.br-são-paulo ix:equinix-sydney ix:epix.warszawa', no: 'KP', by: 'Серверы Valve, загрузки из своей сети и через Akamai', est: 1 }),
  a('psn', 'PlayStation Network', 'games', 'game', 130, { core: GAME, fo: 0.3, pin: ['aws:us-east-1', 0.3], edge: AK, soft: 0.1, no: 'KP RU', by: 'AWS, загрузки через Akamai' }),
  a('xbox', 'Xbox', 'games', 'game', 200, { core: AZ, fo: 0.4, edge: AK, soft: 0.4, no: 'KP', by: 'Microsoft Azure, загрузки через Akamai' }),
  a('roblox', 'Roblox', 'games', 'game', 400, { core: 'ix:equinix-ashburn*4 ix:equinix-chicago*3 ix:de-cix-frankfurt*2 ix:linx-lon1 ix:equinix-singapore*2 ix:jpnap-tokyo ix:ix.br-são-paulo ix:any2west*2', fo: 0.5, pin: ['aws:us-east-1', 0.25], edge: AK, soft: 0.4, no: BIG, by: 'Свои дата-центры в США и узлы по миру, часть в AWS', est: 1 }),
  a('fortnite', 'Fortnite', 'games', 'game', 110, { core: GAME, fo: 0.3, pin: ['aws:us-east-1', 0.45], edge: AK, soft: 0.2, no: BIG, by: 'AWS, загрузки через Akamai' }),
  a('minecraft', 'Minecraft', 'games', 'game', 200, { core: AZ, fo: 0.45, edge: '', no: 'KP', by: 'Microsoft Azure' }),
  a('epic', 'Epic Games Store', 'games', 'game', 75, { core: AWS2, fo: 0.25, pin: ['aws:us-east-1', 0.45], edge: AK, soft: 0.2, no: BIG, by: 'AWS, загрузки через Akamai' }),
  a('lol', 'League of Legends', 'games', 'game', 130, { core: 'aws:us-west-2 aws:us-east-2*3 aws:eu-central-1*4 aws:ap-northeast-2*2 aws:sa-east-1*2 aws:ap-southeast-1*2 aws:ap-northeast-1', fo: 0.05, edge: CF, soft: 0.1, no: 'KP', by: 'AWS, защита и загрузки через Cloudflare' }),
  a('nintendo', 'Nintendo Switch Online', 'games', 'game', 40, { core: GCP + ' aws:us-west-2 aws:ap-northeast-1*3', fo: 0.35, edge: AK, soft: 0.1, no: US_OUT, by: 'Google Cloud и AWS, загрузки через Akamai', est: 1 }),
  a('pokemongo', 'Pokémon GO', 'games', 'game', 70, { core: 'gcp:us-central1*4 gcp:europe-west1*2 gcp:asia-east1', fo: 0.3, no: US_OUT, by: 'Google Cloud' }),
  a('clash', 'Clash Royale', 'games', 'game', 60, { core: 'aws:us-east-1*5 aws:eu-west-1', fo: 0.05, edge: AK, soft: 0.5, no: US_OUT, by: 'AWS' }),
  a('genshin', 'Genshin Impact', 'games', 'game', 50, { core: 'alibaba:cn-shanghai*3 alibaba:eu-central-1*2 alibaba:us-east-1*2 alibaba:ap-northeast-1*2 alibaba:ap-southeast-1', fo: 0.05, edge: AK, soft: 0.3, no: 'KP', by: 'Alibaba Cloud, загрузки через Akamai', est: 1 }),

  a('amazon', 'Amazon', 'shop', 'shop', 2500, { core: AWS, fo: 0.55, pin: ['aws:us-east-1', 0.15], edge: AK, soft: 0.7, no: BIG, by: 'AWS, картинки через CloudFront, Akamai и Fastly' }),
  a('ebay', 'eBay', 'shop', 'shop', 135, { core: 'ix:equinix-dallas*2 ix:denver-ix*3 ix:equinix-san-jose', fo: 0.6, edge: AK, soft: 0.4, no: BIG, by: 'Свои дата-центры в США, раздача через Akamai', est: 1 }),
  a('paypal', 'PayPal', 'shop', 'pay', 430, { core: 'gcp:us-central1*3 gcp:us-west1*2 gcp:us-east4*2 ix:equinix-dallas', fo: 0.6, edge: FA, soft: 0.3, no: US_OUT, by: 'Google Cloud и свои дата-центры в США, вход через Fastly', est: 1 }),
  a('booking', 'Booking', 'shop', 'travel', 150, { core: 'ix:ams-ix*3 ix:linx-lon1*2 ix:de-cix-frankfurt*2 aws:eu-west-1', fo: 0.6, edge: CF, soft: 0.6, no: US_OUT, by: 'Свои дата-центры в Европе и AWS', est: 1 }),
  a('github', 'GitHub', 'shop', 'dev', 180, { core: 'ix:equinix-ashburn*3 azure:eastus*2 azure:centralus', fo: 0.35, edge: FA, soft: 0.3, no: 'KP', by: 'Свой дата-центр в Вирджинии и Azure, страницы раздаёт Fastly' }),
  a('airbnb', 'Airbnb', 'shop', 'travel', 200, { core: 'aws:us-east-1*5 aws:us-west-2', fo: 0.25, edge: AK, soft: 0.5, no: US_OUT, by: 'AWS' }),
  a('aliexpress', 'AliExpress', 'shop', 'shop', 200, { core: 'alibaba:cn-hangzhou*3 alibaba:cn-shanghai*2 alibaba:ap-southeast-1*2 alibaba:eu-central-1*3 alibaba:us-east-1*2', fo: 0.5, edge: AK, soft: 0.6, no: 'KP IN', by: 'Alibaba Cloud', est: 1 }),
  a('shopify', 'Shopify', 'shop', 'shop', 700, { core: 'gcp:us-central1*3 gcp:us-east4*2 gcp:europe-west1*2 gcp:asia-southeast1', fo: 0.45, edge: CF, soft: 0, no: BIG, by: 'Google Cloud, вход через Cloudflare' }),
  a('etsy', 'Etsy', 'shop', 'shop', 90, { core: 'gcp:us-central1*4 gcp:us-east4', fo: 0.3, edge: FA, soft: 0.2, no: US_OUT, by: 'Google Cloud, раздача Fastly' }),
  a('uber', 'Uber', 'shop', 'travel', 180, { core: 'oracle:us-ashburn-1*3 oracle:us-phoenix-1*2 gcp:us-east4*2 gcp:us-central1', fo: 0.55, edge: CF, soft: 0.4, no: US_OUT, by: 'Oracle Cloud и Google Cloud' }),
  a('revolut', 'Revolut', 'shop', 'pay', 60, { core: 'gcp:europe-west2*3 gcp:europe-west3*2 gcp:europe-west1', fo: 0.45, edge: CF, soft: 0.2, no: US_OUT, cont: 'EU', by: 'Google Cloud в Европе', est: 1 }),
  a('wise', 'Wise', 'shop', 'pay', 15, { core: 'aws:eu-central-1*3 aws:eu-west-1', fo: 0.35, edge: CF, soft: 0.1, no: US_OUT, by: 'AWS в Европе', est: 1 }),
  a('stackoverflow', 'Stack Overflow', 'shop', 'dev', 90, { core: 'gcp:us-central1*2 gcp:us-east1*3', fo: 0.4, edge: CF, soft: 0.1, no: 'KP', by: 'Google Cloud, вход через Cloudflare', est: 1 }),
  a('bbc', 'BBC', 'shop', 'news', 450, { core: 'aws:eu-west-1*4 aws:eu-west-2*2', fo: 0.4, edge: FA, soft: 0.3, no: 'CN KP RU', by: 'AWS в Ирландии, раздают Fastly и Akamai' }),
  a('nytimes', 'The New York Times', 'shop', 'news', 150, { core: 'gcp:us-east4*3 gcp:us-central1*2', fo: 0.4, edge: FA, soft: 0.1, no: BIG, by: 'Google Cloud, страницы раздаёт Fastly' }),
  a('zalando', 'Zalando', 'shop', 'shop', 52, { core: 'aws:eu-central-1*4 aws:eu-west-1', fo: 0.25, edge: AK, soft: 0.4, only: 'DE FR NL PL IT ES BE CH AT SE DK FI NO CZ', no: 'KP', by: 'AWS во Франкфурте' }),
  a('appstore', 'App Store', 'shop', 'shop', 850, { core: APPLE, fo: 0.6, edge: AK, soft: 0.35, no: 'KP', by: 'Дата-центры Apple, загрузки через Akamai', est: 1 }),
  a('googleplay', 'Google Play', 'shop', 'shop', 2500, { core: G, fo: 0.75, edge: NEAR, soft: 0.8, no: BIG, by: 'Дата-центры Google' }),
]
export const APP_IDX = new Map(APPS.map((x, i) => [x.id, i]))

/** What a function shows: how a delay turns into the number a person would notice. */
export type FnUnit = 'start' | 'quality' | 'buffer' | 'time' | 'delay' | 'ping' | 'speed' | 'call'
export interface FnDef { id: string; name: string; u: FnUnit; core: number; edge: number; store?: number; w: number /* weight in the state of the site */; t: number /* usual time on a good line, s (mail and messages: delivery) */ }
const f = (id: string, name: string, u: FnUnit, core: number, edge: number, w: number, t: number, store = 0): FnDef => ({ id, name, u, core, edge, w, t, store })
export const FNS: Record<AppKind, FnDef[]> = {
  video: [f('watch', 'Запуск видео', 'start', 0.12, 1, 0.36, 0.9), f('quality', 'Качество видео', 'quality', 0.05, 1, 0.12, 0.5), f('buffer', 'Буферизация', 'buffer', 0.05, 1, 0.12, 0.5), f('upload', 'Загрузка роликов', 'speed', 1, 0, 0.08, 1.4, 0.3), f('comments', 'Комментарии', 'time', 1, 0, 0.1, 0.4), f('search', 'Поиск', 'time', 1, 0, 0.12, 0.4), f('login', 'Вход', 'time', 1, 0, 0.1, 0.5)],
  stream: [f('watch', 'Запуск трансляции', 'start', 0.8, 0.2, 0.34, 1.4), f('quality', 'Качество видео', 'quality', 0.8, 0, 0.14, 0.6), f('buffer', 'Буферизация', 'buffer', 0.8, 0, 0.14, 0.6), f('chat', 'Чат', 'delay', 1, 0, 0.16, 0.3), f('search', 'Поиск каналов', 'time', 1, 0.6, 0.12, 0.5), f('login', 'Вход', 'time', 1, 0.6, 0.1, 0.5)],
  short: [f('watch', 'Запуск ролика', 'start', 0.3, 0.9, 0.34, 0.5), f('feed', 'Лента рекомендаций', 'time', 1, 0.2, 0.22, 0.5), f('quality', 'Качество видео', 'quality', 0.1, 0.9, 0.1, 0.5), f('buffer', 'Буферизация', 'buffer', 0.1, 0.9, 0.1, 0.5), f('upload', 'Загрузка роликов', 'speed', 1, 0, 0.1, 1.2), f('comments', 'Комментарии', 'time', 1, 0, 0.14, 0.4)],
  music: [f('play', 'Запуск песни', 'start', 0.25, 1, 0.42, 0.4), f('buffer', 'Паузы в музыке', 'buffer', 0.05, 1, 0.14, 0.4), f('search', 'Поиск', 'time', 1, 0.2, 0.16, 0.4), f('playlists', 'Плейлисты', 'time', 1, 0.1, 0.16, 0.4), f('login', 'Вход', 'time', 1, 0.1, 0.12, 0.5)],
  mail: [f('login', 'Вход', 'time', 1, 0.1, 0.24, 0.7), f('send', 'Отправка писем', 'time', 1, 0, 0.22, 0.6), f('receive', 'Получение писем', 'time', 1, 0, 0.22, 0.5), f('delay', 'Задержка доставки', 'delay', 1, 0, 0.12, 4), f('files', 'Вложения', 'speed', 1, 0, 0.1, 1.2), f('calendar', 'Календарь', 'time', 1, 0, 0.1, 0.5)],
  chat: [f('msg', 'Доставка сообщений', 'delay', 1, 0.15, 0.5, 0.4), f('call', 'Звонки', 'call', 1, 0, 0.18, 0.3), f('files', 'Отправка файлов', 'speed', 1, 0.3, 0.16, 1), f('login', 'Вход', 'time', 1, 0.3, 0.16, 0.6)],
  social: [f('feed', 'Лента', 'time', 0.9, 0.4, 0.4, 0.6), f('photos', 'Фото и видео', 'start', 0.1, 1, 0.22, 0.5), f('post', 'Публикация', 'time', 1, 0.2, 0.14, 0.8), f('dm', 'Личные сообщения', 'delay', 1, 0.1, 0.12, 0.5), f('login', 'Вход', 'time', 1, 0.2, 0.12, 0.6)],
  search: [f('query', 'Поисковый запрос', 'time', 1, 0.1, 0.6, 0.3), f('images', 'Картинки', 'time', 0.5, 0.6, 0.16, 0.5), f('hints', 'Подсказки', 'time', 0.8, 0.2, 0.12, 0.1), f('news', 'Новости', 'time', 1, 0.1, 0.12, 0.4)],
  ai: [f('answer', 'Ответ на вопрос', 'time', 1, 1, 0.5, 1.6), f('speed', 'Скорость ответа', 'speed', 1, 0.2, 0.14, 1), f('files', 'Загрузка файлов', 'speed', 1, 1, 0.14, 1.2), f('login', 'Вход', 'time', 1, 1, 0.22, 0.6)],
  wiki: [f('read', 'Чтение статей', 'time', 0.1, 1, 0.6, 0.4), f('search', 'Поиск', 'time', 1, 0.3, 0.16, 0.4), f('images', 'Картинки', 'time', 0.15, 1, 0.12, 0.5), f('edit', 'Правка статей', 'time', 1, 0.3, 0.12, 0.9)],
  maps: [f('map', 'Загрузка карты', 'time', 0.2, 1, 0.42, 0.5), f('route', 'Маршруты', 'time', 1, 0, 0.26, 0.6), f('search', 'Поиск мест', 'time', 1, 0, 0.2, 0.4), f('traffic', 'Пробки', 'time', 1, 0, 0.12, 0.4)],
  game: [f('ping', 'Пинг', 'ping', 1, 0, 0.26, 0.05), f('login', 'Вход', 'time', 1, 0, 0.3, 0.8), f('match', 'Поиск матча', 'delay', 1, 0, 0.24, 12), f('download', 'Скачивание', 'speed', 0.1, 1, 0.2, 1, 0.3)],
  shop: [f('open', 'Каталог', 'time', 0.5, 0.9, 0.34, 0.7), f('search', 'Поиск товаров', 'time', 1, 0.3, 0.2, 0.5), f('cart', 'Корзина', 'time', 1, 0.2, 0.18, 0.5), f('pay', 'Оплата', 'time', 1, 0.2, 0.18, 1.2), f('images', 'Картинки', 'time', 0.05, 1, 0.1, 0.5)],
  pay: [f('pay', 'Платежи', 'time', 1, 0.7, 0.42, 1), f('balance', 'Баланс и история', 'time', 1, 0.6, 0.22, 0.6), f('login', 'Вход', 'time', 1, 0.8, 0.22, 0.7), f('notify', 'Уведомления об операциях', 'delay', 1, 0, 0.14, 2)],
  travel: [f('search', 'Поиск', 'time', 1, 0.5, 0.36, 0.9), f('book', 'Заказ', 'time', 1, 0.3, 0.26, 1.2), f('photos', 'Фотографии', 'time', 0.05, 1, 0.12, 0.6), f('map', 'Карта', 'time', 0.6, 0.5, 0.12, 0.6), f('chat', 'Сообщения', 'delay', 1, 0.1, 0.14, 0.6)],
  dev: [f('read', 'Просмотр кода и страниц', 'time', 0.8, 0.7, 0.36, 0.7), f('push', 'Отправка изменений', 'speed', 1, 0, 0.24, 1.3), f('build', 'Автоматические сборки', 'delay', 1, 0, 0.16, 18), f('search', 'Поиск', 'time', 1, 0.2, 0.12, 0.6), f('login', 'Вход', 'time', 1, 0.3, 0.12, 0.6)],
  meet: [f('join', 'Вход во встречу', 'time', 1, 0.2, 0.3, 1.4), f('call', 'Звук и видео', 'call', 1, 0, 0.32, 0.4), f('msg', 'Чат', 'delay', 1, 0, 0.16, 0.4), f('share', 'Показ экрана', 'time', 1, 0, 0.12, 0.9), f('files', 'Отправка файлов', 'speed', 1, 0.1, 0.1, 1)],
  drive: [f('open', 'Открытие файлов', 'time', 1, 0.2, 0.32, 0.7, 0.6), f('sync', 'Синхронизация', 'delay', 1, 0, 0.22, 3, 0.4), f('upload', 'Загрузка в облако', 'speed', 1, 0, 0.18, 1, 0.8), f('download', 'Скачивание', 'speed', 0.8, 0.2, 0.16, 1, 0.8), f('login', 'Вход', 'time', 1, 0.1, 0.12, 0.6)],
  tool: [f('open', 'Открытие', 'time', 1, 0.8, 0.36, 0.8), f('save', 'Сохранение', 'time', 1, 0.4, 0.28, 0.5), f('sync', 'Совместная работа', 'delay', 1, 0.3, 0.16, 0.4), f('login', 'Вход', 'time', 1, 0.8, 0.2, 0.6)],
  news: [f('read', 'Чтение новостей', 'time', 0.2, 1, 0.6, 0.6), f('video', 'Видео', 'start', 0.2, 1, 0.16, 1), f('search', 'Поиск', 'time', 1, 0.3, 0.12, 0.5), f('login', 'Вход', 'time', 1, 0.2, 0.12, 0.6)],
}
export const fnsOf = (x: AppDef) => FNS[x.kind]
