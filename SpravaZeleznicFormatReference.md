

This file serves as a reference of the decoded json:




Fields in train properties:

- `a` - "Azimut" - "Směr" (in degrees)
- `fn`  - "" - "Výchozí stanice"
- `ln` - "" - "Cílová stanice"
- `cna` - "Last confirmed station" - "Potvrzená stanice"
- `cp` - "Scheduled time" - "Pravidenlý odjezd"
- `cr` - "Expected time" - "Skutečný odjezd"
- `nsn` - "Next station" - "Následující stanice"
- `nst` - "Scheduled arrival" - "Pravidenlý příjezd"
- `nsp` - "Expected arrival" - "Skutečný příjezd"
- `nsn70` - "5-digit railway station code" - "Kód následující stanice"
- `zst_sr70` - "SR70 code associated with the confirmed station" - "SR70 kód dopravního bodu"
- `nna` - "Notes"? - "Poznámky následující stanice"?
- `r` - "Carrier ID"? - "ID dopravce"?
- `s` - "Flags" - "" (NAD, Likely 0 = normal train, 1 = substitute bus service)
- `di` - "Diversion" - "Příznak odklonu" (Likely 0 = normal route, > 0 = diverted/rerouted train)
- `na`  - "Train name" - "Název vlaku"
- `tt`  - "Train type" - "Typ vlaku" (R, EC, Sp, Os,...)
- `tn`  - "Train number" - "Číslo vlaku"
- `type` - "Object type" - "Typ objektu" (V = Vlak = Train)
- `d`   - "" - "Dopravce"
- `pde` - "" - "Spoždění (formátováno)"
- `de` - "Delay" - "Spoždění"
- `id` - "Unique ID" - "Unikátní identifikátor jízdy" 

- `e` (probably error code?)
- `rr` (unknown number)
