from pathlib import Path
from statistics import mean
import csv, math

path = Path(__file__).with_name('sprint-flow.csv')
with path.open(encoding='utf-8-sig') as source:
    rows = list(csv.DictReader(source))
print('# LibSearch — спринт есебі')
print('Дерек: оқу симуляциясы, sprint-flow.csv.')
for sprint in ('1', '2'):
    subset = [r for r in rows if r['Спринт'] == sprint]
    durations = sorted(int(r['Done day'])-int(r['Start day']) for r in subset)
    print(f'- Спринт {sprint}: Done {len(subset)}, cycle avg {mean(durations):.2f} күн, p85 {durations[math.ceil(.85*len(durations))-1]} күн.')
print('Шешім керек: келесі циклде ұзақ тапсырмаларды жеке тексерілетін пакеттерге бөлу.')
