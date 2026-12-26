import type { ComponentChildren } from 'preact'
import { Attack, Attacks, OpScreen } from './attack'
import { Maker } from './build'
import { Bills, First, Life, Loss, Sector } from './life'
import { How, Layers, More } from './more'
import type { LabScreen } from './state'
import { Compare, Cuts, Land, List, Virus } from './virus'

export function LabPage({ x }: { x: LabScreen }): ComponentChildren {
  switch (x.p) {
    case 'new': return <Maker key="new" />; case 'tune': return <Maker key={x.id} id={x.id} />; case 'vir': return <Virus key={x.id} id={x.id!} />; case 'list': return <List />; case 'cmp': return <Compare id={x.id} />; case 'cuts': return <Cuts id={x.id!} />; case 'land': return <Land key={x.cc} cc={x.cc!} />
    case 'atk': return <Attack key={x.id} id={x.id} />; case 'atks': return <Attacks />; case 'op': return <OpScreen id={x.id!} />
    case 'life': return <Life />; case 'sec': return <Sector key={x.id} s={x.id as never} />; case 'first': return <First />; case 'bills': return <Bills />; case 'loss': return <Loss />
    case 'layers': return <Layers />; case 'more': return <More />; case 'how': return <How />
  }
}
