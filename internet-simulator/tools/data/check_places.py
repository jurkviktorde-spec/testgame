from places import Places
import re
P=Places()
for l in open('raw/cloud_regions.txt'):
    if l[0]!='#': a=l.rstrip('\n').split('|'); P.find(a[2],a[3],a[4])
for l in open('raw/own_dc.txt'):
    if l[0]!='#': a=l.rstrip('\n').split('|'); P.find(a[1],a[2],a[3])
for l in open('raw/operators.txt'):
    if l[0]!='#': a=l.rstrip('\n').split('|'); P.find(a[2],a[3],a[4])
for l in open('raw/dns_roots.txt'):
    if l[0]!='#':
        a=l.rstrip('\n').split('|'); P.find(a[3],a[4],a[5]); [P.parse(x) for x in a[6].split(';')]
for l in open('raw/cdn.txt'):
    [P.parse(x) for x in l.rstrip('\n').split('|')[1].split(';')]
for l in open('raw/cables.txt'):
    if l[0]!='#':
        [P.parse(x) for b in l.rstrip('\n').split('|')[5].split(';') for x in b.split('>')]
print('\n'.join(sorted(P.missing,key=lambda s:s[-2:]))); print('---')
for k,v in P.ambiguous.items(): print(k,v)
