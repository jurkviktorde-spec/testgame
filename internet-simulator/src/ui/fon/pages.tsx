import type { ComponentChildren } from 'preact'
import type { FonScreen } from './state'
import { BuildPage, Config, UpdPage, Upds } from './firmware'
import { Cuts, Day, Events, Metric, Money, Sum } from './numbers'
import { Maker, ModelPage, Models } from './phones'
import { LayersPage, More, New, Setup } from './start'
import { Faults, LandPage, Lands, Market, People, Sell } from './world'

export function FonPage({ x }: { x: FonScreen }): ComponentChildren {
  switch (x.p) {
    case 'new': return <New />; case 'setup': return <Setup />; case 'more': return <More />; case 'layers': return <LayersPage />; case 'sum': return <Sum />; case 'metric': return <Metric k={x.key ?? 'fleet'} cut={x.cut ?? ''} name={x.name ?? ''} />; case 'cuts': return <Cuts />; case 'money': return <Money />; case 'events': return <Events />; case 'day': return <Day />
    case 'upds': return <Upds />; case 'upd': return <UpdPage id={x.id!} />; case 'build': return <BuildPage />; case 'config': return <Config />; case 'models': return <Models />; case 'model': return <ModelPage id={x.id!} />; case 'maker': return <Maker />
    case 'lands': return <Lands />; case 'land': return <LandPage cc={x.cc!} />; case 'sell': return <Sell />; case 'market': return <Market cc={x.cc ?? 'DE'} />; case 'people': return <People />; case 'faults': return <Faults />
  }
}
