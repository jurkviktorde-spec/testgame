import type { ComponentChildren } from 'preact'
import type { IspScreen } from './state'
import { New, Enter, Setup } from './start'
import { Area, Crowd, Holes, LayersPage, Place, Tower, Towers, Zone } from './places'
import { Cuts, Events, Metric, Money, Sum } from './numbers'
import { Clients, Grow, Market, TariffPage, Tariffs, Web } from './people'
import { Faults, HomeNet, Licences, More, Net } from './network'

export function IspPage({ x }: { x: IspScreen }): ComponentChildren {
  switch (x.p) {
    case 'new': return <New />; case 'enter': return <Enter />; case 'setup': return <Setup />; case 'sum': return <Sum />; case 'metric': return <Metric k={x.key ?? 'all'} cut={x.cut ?? ''} name={x.name ?? ''} />; case 'cuts': return <Cuts />; case 'money': return <Money />; case 'events': return <Events />
    case 'tariffs': return <Tariffs />; case 'tariff': return <TariffPage id={x.id ?? 0} kind={x.kind ?? 'm'} />; case 'clients': return <Clients />; case 'grow': return <Grow />; case 'market': return <Market />; case 'web': return <Web />
    case 'more': return <More />; case 'net': return <Net />; case 'home': return <HomeNet />; case 'faults': return <Faults />; case 'licences': return <Licences />
    case 'towers': return <Towers only={x.cut ?? ''} />; case 'tower': return <Tower id={x.id!} />; case 'zone': return <Zone id={x.id!} />; case 'crowd': return <Crowd id={x.id!} />; case 'place': return <Place lat={x.lat!} lon={x.lon!} />; case 'area': return <Area poly={x.poly!} kind={x.kind === 'h' ? 'h' : 'm'} />; case 'layers': return <LayersPage />; case 'holes': return <Holes />
  }
}
