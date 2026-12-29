# Unit Design

> **[PROPOSED — NOT FULLY IMPLEMENTED]** This catalog contains 43 proposed unit types with their source baseline values, roles, terrain effects and capabilities. The list is retained as a design proposal; it is not evidence that these units or mechanics work in the game. Numerical balance has not been independently verified. The older `references/military-unit-database.txt` remains an input to existing validation tooling, which currently reports a mismatch; this Markdown catalog does not fix that tooling issue.

Shared combat and progression rules are governed by the root [Game Design](../GAME_DESIGN.md). Values or mechanics copied from the old catalog remain **proposed** unless the root document marks them decided. Unspecified combat values default to zero and unspecified terrain modifiers to neutral.

## Reference terms and target classes

| Term | Meaning |
|---|---|
| HP | Maximum hit points |
| ATK | Offensive combat strength |
| DEF | Defensive combat strength |
| Speed | Base movement speed |
| Sight | Visual detection radius |
| Range | Direct attack range |
| Radius | Aircraft operational radius |

| Target class | Targets |
|---|---|
| Soft | Infantry and unarmoured ground units |
| Hard | Armoured vehicles and ground support units |
| Fixed | Fixed-wing aircraft |
| Rotary | Helicopters |
| Drone | Unmanned aerial vehicles |
| Surface | Surface naval vessels |
| Sub | Submarines |
| Missile | Incoming missiles |
| Building | Infrastructure |
| Civilian | Civilian population |

All combat statistics are expressed as ATK / DEF. Unspecified combat values default to zero. Unspecified terrain modifiers default to neutral. All units have independent research upgrade potential. Upgrade-gated capabilities are not baseline capabilities.

## Proposed unit roster


## Infantry



### Motorized Infantry

- **Class:** Soft
- **HP:** 30
- **Speed:** 1.20
- **Sight:** 48

**Combat**
- **Soft:** 6.0 / 7.6
- **Hard:** 4.6 / 5.8
- **Fixed:** 0.0 / 0.6
- **Rotary:** 0.0 / 1.2
- **Building:** 0.2 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Urban:     +35% DEF
- Mountain:  -25% ATK

**Capabilities**
- Capture territory
- Low radar signature
- Strategic airlift through research
- Ranged mortar attack through research
- Maximum upgraded mortar range: 24

**Role**
- General-purpose infantry, occupation and urban defence.
- Relatively inexpensive and versatile.



### Mechanized Infantry

- **Class:** Soft
- **HP:** 44
- **Speed:** 1.20
- **Sight:** 48

**Combat**
- **Soft:** 6.0 / 7.6
- **Hard:** 11.0 / 13.8
- **Fixed:** 0.0 / 2.6
- **Rotary:** 0.0 / 3.8
- **Drone:** 0.0 / 1.0
- **Building:** 0.2 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Plains:    +50% ATK
- Mountain:  -35% ATK

**Capabilities**
- Capture territory
- Strong anti-armour capabilities
- Low radar signature
- Upgraded NBC protection
- Upgraded strategic airlift

**Role**
- Heavy infantry supporting armoured formations.
- Particularly effective against enemy armour.



### Naval Infantry

- **Class:** Soft
- **HP:** 42
- **Speed:** 1.32
- **Sight:** 48

**Combat**
- **Soft:** 10.0 / 6.0
- **Hard:** 9.0 / 5.4
- **Fixed:** 0.0 / 2.0
- **Rotary:** 0.0 / 2.4
- **Building:** 0.2 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Urban:     +50% ATK
- Mountain:  -50% ATK

**Capabilities**
- Capture territory
- Amphibious landing
- Embark and disembark without harbours
- Low radar signature

**Role**
- Coastal invasions and offensive urban warfare.



### Airmobile Infantry

- **Class:** Soft
- **HP:** 30
- **Ground speed:** 0.12
- **Sight:** 48

**Combat**
- **Soft:** 11.0 / 7.2
- **Hard:** 7.0 / 4.6
- **Fixed:** 0.0 / 0.6
- **Rotary:** 0.0 / 1.4
- **Building:** 0.2 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Urban:     +25% DEF
- Mountain:  -25% ATK

**Capabilities**
- Capture territory
- Helicopter-based air assault
- Bypass normal ground movement routes
- Strategic airlift

**Role**
- Rapid deployment, airborne attacks and flanking.

**Weakness**
- Extremely limited conventional ground mobility.



### Special Forces

- **Class:** Soft
- **HP:** 30
- **Speed:** 1.56
- **Sight:** 48

**Combat**
- **Soft:** 13.0 / 8.6
- **Hard:** 7.0 / 4.6
- **Fixed:** 0.0 / 1.4
- **Rotary:** 0.0 / 2.6
- **Building:** 0.2 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Mountain:  +50% ATK

**Capabilities**
- Stealth movement
- Scout enemy formations
- Reveal stealth ground units
- NBC protection
- Upgraded air assault
- Upgraded amphibious deployment
- Cannot capture territory

**Role**
- Infiltration, reconnaissance and specialised offensives.



### National Guard

- **Class:** Soft
- **HP:** 30
- **Speed:** 1.56
- **Sight:** 30

**Combat**
- **Soft:** 3.0 / 5.2
- **Hard:** 1.0 / 1.8
- **Fixed:** 0.0 / 0.6
- **Rotary:** 0.0 / 1.0
- **Building:** 0.2 / 0.0
- **Civilian:** 2.0 / 0.0

**Terrain**
- Plains:    +25% DEF

**Capabilities**
- Capture territory
- Rapid mobilisation
- Low recruitment cost
- Low radar signature
- Suppress insurgencies
- Recruitment health affected by city morale

**Role**
- Inexpensive defensive garrisons and occupation forces.



### Mercenary

- **Class:** Soft
- **HP:** 30
- **Speed:** 1.20
- **Sight:** 30

**Combat**
- **Soft:** 9.0 / 4.6
- **Hard:** 2.0 / 1.0
- **Fixed:** 0.0 / 0.6
- **Rotary:** 0.0 / 1.0
- **Building:** 1.0 / 0.0
- **Civilian:** 10.0 / 0.0

**Terrain**
- Plains:    -25% DEF

**Capabilities**
- Rapid recruitment
- Primarily money-based recruitment
- Recruitment from mercenary outposts
- Cannot capture territory

**Role**
- Rapidly recruited auxiliary offensive infantry.



### Mountain Infantry

- **Class:** Soft
- **HP:** 30
- **Speed:** 1.20
- **Sight:** 30

**Combat**
- **Soft:** 6.0 / 7.6
- **Hard:** 4.0 / 5.0
- **Fixed:** 0.0 / 0.6
- **Rotary:** 0.0 / 1.2
- **Building:** 0.2 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Mountain:  +50% DEF
- Jungle:    -50% ATK

**Capabilities**
- Capture territory
- Specialised mountain warfare
- Low radar signature
- Upgraded strategic airlift

**Role**
- Mountain warfare and defensive operations.



## Armoured Vehicles



### Combat Reconnaissance Vehicle (Crv)

- **Class:** Hard
- **HP:** 40
- **Speed:** 1.56
- **Sight:** 48

**Combat**
- **Soft:** 9.0 / 9.0
- **Hard:** 3.0 / 3.0
- **Fixed:** 0.0 / 2.0
- **Rotary:** 0.0 / 3.0
- **Building:** 0.2 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Scout enemy formations
- Upgraded stealth ground detection
- Upgraded air assault
- Upgraded strategic airlift
- Cannot capture territory

**Role**
- Reconnaissance and light anti-infantry support.



### Armoured Fighting Vehicle (Afv)

- **Class:** Hard
- **HP:** 60
- **Speed:** 1.56
- **Sight:** 30

**Combat**
- **Soft:** 14.0 / 14.0
- **Hard:** 11.6 / 11.6
- **Fixed:** 0.0 / 2.0
- **Rotary:** 0.0 / 2.0
- **Building:** 0.6 / 0.0
- **Civilian:** 6.0 / 0.0

**Terrain**
- Desert:    +50% ATK
- Jungle:    -25% ATK

**Capabilities**
- Strong anti-infantry combat
- Mobile armoured fire support
- Upgraded NBC protection
- Upgraded strategic airlift
- Cannot capture territory

**Role**
- General-purpose medium armour.



### Amphibious Combat Vehicle (Acv)

- **Class:** Hard
- **HP:** 50
- **Speed:** 1.56
- **Sight:** 30

**Combat**
- **Soft:** 14.0 / 14.0
- **Hard:** 10.0 / 10.0
- **Fixed:** 0.0 / 2.0
- **Rotary:** 0.0 / 2.0
- **Building:** 0.6 / 0.0
- **Civilian:** 6.0 / 0.0

**Terrain**
- Jungle:    +50% ATK
- Mountain:  -25% ATK

**Capabilities**
- Amphibious deployment
- Embark and disembark without harbours
- Upgraded scouting
- Upgraded stealth detection
- Upgraded NBC protection
- Cannot capture territory

**Role**
- Armoured support during amphibious invasions.



### Main Battle Tank (Mbt)

- **Class:** Hard
- **HP:** 100
- **Speed:** 1.20
- **Sight:** 30

**Combat**
- **Soft:** 16.0 / 16.0
- **Hard:** 16.0 / 16.0
- **Fixed:** 0.0 / 1.0
- **Rotary:** 0.0 / 2.0
- **Building:** 1.0 / 0.0
- **Civilian:** 6.0 / 0.0

**Terrain**
- Plains:    +50% ATK
- Mountain:  -50% ATK

**Capabilities**
- Heavy direct-fire combat
- High damage absorption
- Upgraded NBC protection
- Late-game strategic airlift
- Cannot capture territory

**Role**
- Heavy frontline breakthrough and damage absorption.

**Weakness**
- Difficult terrain, aircraft and specialised anti-tank units.



### Tank Destroyer (Td)

- **Class:** Hard
- **HP:** 50
- **Speed:** 1.56
- **Sight:** 30

**Combat**
- **Soft:** 6.0 / 6.0
- **Hard:** 22.0 / 22.0
- **Building:** 0.6 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Urban:     +50% DEF
- Mountain:  -25% ATK

**Capabilities**
- Specialised anti-armour combat
- Strong urban defensive capabilities
- Upgraded strategic airlift
- Upgraded air assault
- Cannot capture territory

**Role**
- Destroying enemy tanks and armoured formations.



## Artillery



### Towed Artillery

- **Class:** Soft
- **HP:** 20
- **Speed:** 1.20
- **Sight:** 30
- **Range:** 60

**Combat**
- **Soft:** 6.0 / 2.0
- **Hard:** 3.0 / 1.0
- **Surface:** 2.0 / 0.0
- **Building:** 2.0 / 0.0
- **Civilian:** 6.0 / 0.0

**Terrain**
- Mountain:  +25% ATK
- Forest:    -25% ATK

**Capabilities**
- Ranged bombardment
- Anti-infantry fire support
- Upgraded strategic airlift
- Upgraded air assault
- Maximum upgraded range: 90
- Cannot capture territory

**Role**
- Inexpensive early-game ranged support.



### Mobile Artillery

- **Class:** Hard
- **HP:** 52
- **Speed:** 1.56
- **Sight:** 30
- **Range:** 78

**Combat**
- **Soft:** 3.0 / 2.0
- **Hard:** 8.0 / 5.4
- **Surface:** 3.0 / 0.0
- **Building:** 2.0 / 0.0
- **Civilian:** 6.0 / 0.0

**Terrain**
- Mountain:  +25% ATK
- Forest:    -25% ATK

**Capabilities**
- Mobile ranged bombardment
- Armoured protection
- Specialised anti-armour bombardment
- Upgraded strategic airlift
- Upgraded NBC protection
- Cannot capture territory

**Role**
- Durable artillery supporting mechanized armies.



### Multiple Rocket Launcher (Mrl)

- **Class:** Hard
- **HP:** 30
- **Speed:** 1.20
- **Sight:** 30
- **Range:** 90

**Combat**
- **Soft:** 8.0 / 2.6
- **Hard:** 8.0 / 2.6
- **Surface:** 6.0 / 0.0
- **Building:** 3.0 / 0.0
- **Civilian:** 8.0 / 0.0

**Terrain**
- Mountain:  +25% ATK
- Forest:    -25% ATK

**Capabilities**
- Long-range bombardment
- Effective against mixed ground formations
- Coastal naval bombardment
- Upgraded strategic airlift
- Cannot capture territory

**Role**
- Heavy general-purpose ranged fire support.

**Weakness**
- Low durability and poor close-combat performance.



## Ground Support And Air Defence



### Mobile Anti-Air Vehicle (Maav)

- **Class:** Hard
- **HP:** 50
- **Speed:** 1.56
- **Sight:** 31

**Combat**
- **Soft:** 3.2 / 5.2
- **Hard:** 2.0 / 3.4
- **Fixed:** 6.0 / 10.0
- **Rotary:** 7.0 / 11.6
- **Drone:** 8.0 / 13.2
- **Missile:** 1.2 / 2.0
- **Building:** 0.4 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Mountain:  -25% ATK

**Capabilities**
- Mobile air defence
- Automatic aircraft engagement
- Strong anti-helicopter capabilities
- Strong anti-drone capabilities
- Limited missile interception
- Upgraded air defence range
- Upgraded strategic airlift
- Cannot capture territory

**Role**
- Close-range air protection for ground formations.



### Mobile Sam Launcher

- **Class:** Hard
- **HP:** 30
- **Speed:** 1.56
- **Sight:** 30

**Combat**
- **Fixed:** 16.0 / 16.0
- **Missile:** 2.0 / 2.0

**Terrain**
- Jungle:    -25% DEF

**Capabilities**
- Area air defence
- Automatic aircraft engagement
- Radar detection
- Upgraded stealth aircraft detection
- Upgraded strategic airlift
- Cannot capture territory

**Role**
- Dedicated fixed-wing aircraft interception.

**Weakness**
- No helicopter or conventional ground combat capabilities.



### Theater Defence System (Tds)

- **Class:** Hard
- **HP:** 28
- **Speed:** 0.60
- **Sight:** 30

**Combat**
- **Fixed:** 4.0 / 4.0
- **Missile:** 24.0 / 24.0

**Terrain**
- Jungle:    -25% DEF

**Capabilities**
- Strategic missile interception
- Area missile defence
- Radar detection
- Upgraded stealth aircraft detection
- Upgraded strategic airlift
- Cannot capture territory

**Role**
- Protecting strategic infrastructure and population centres
- from missile attacks.



### Mobile Radar

- **Class:** Hard
- **HP:** 30
- **Speed:** 1.56
- **Sight:** 30

**Combat**
- **Soft:** 1.0 / 1.0
- **Hard:** 1.0 / 1.0

**Terrain**
- Neutral

**Capabilities**
- Long-range radar surveillance
- Detect formations beyond visual range
- Upgraded scouting
- Upgraded stealth ground detection
- Upgraded stealth aircraft detection
- Upgraded strategic airlift
- Cannot capture territory

**Role**
- Battlefield intelligence and early warning.



## Helicopters



### Helicopter Gunship

- **Class:** Rotary
- **HP:** 36
- **Speed:** 8.40
- **Sight:** 60

**Combat**
- **Soft:** 14.0 / 0.0
- **Hard:** 4.0 / 0.0
- **Rotary:** 4.0 / 4.0
- **Drone:** 4.0 / 4.0
- **Surface:** 2.0 / 0.0
- **Civilian:** 3.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Anti-infantry ground attack
- Carrier operations
- Air patrol
- Low radar signature
- Upgraded stealth ground detection

**Role**
- Destroying infantry and unarmoured formations.



### Attack Helicopter

- **Class:** Rotary
- **HP:** 40
- **Speed:** 8.40
- **Sight:** 38

**Combat**
- **Soft:** 5.0 / 0.0
- **Hard:** 17.0 / 0.0
- **Rotary:** 8.0 / 8.0
- **Surface:** 3.0 / 0.0
- **Building:** 0.2 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Specialised anti-armour attacks
- Carrier operations
- Air patrol
- Low radar signature
- Upgraded operational radius

**Role**
- Destroying tanks and armoured support units.



### Anti-Submarine Warfare Helicopter (Asw)

- **Class:** Rotary
- **HP:** 34
- **Speed:** 9.00
- **Sight:** 38

**Combat**
- **Soft:** 4.0 / 0.0
- **Hard:** 2.0 / 0.0
- **Rotary:** 3.0 / 3.0
- **Drone:** 4.0 / 4.0
- **Surface:** 7.0 / 0.0
- **Sub:** 13.0 / 13.0
- **Civilian:** 2.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Reveal stealth submarines
- Sonar detection
- Radar detection
- Carrier operations
- Maritime patrol

**Role**
- Submarine hunting and fleet protection.



## Fighters And Multirole Aircraft



### Air Superiority Fighter (Asf)

- **Class:** Fixed
- **HP:** 40
- **Speed:** 14.40
- **Sight:** 30

**Combat**
- **Soft:** 4.0 / 0.0
- **Hard:** 3.0 / 0.0
- **Fixed:** 13.0 / 13.0
- **Rotary:** 17.0 / 17.0
- **Drone:** 20.0 / 20.0
- **Surface:** 2.0 / 0.0
- **Civilian:** 2.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Air interception
- Air superiority patrol
- Radar detection
- Upgraded cruise missile compatibility

**Role**
- Establishing air superiority and protecting friendly aircraft.



### Naval Air Superiority Fighter

- **Class:** Fixed
- **HP:** 40
- **Speed:** 14.40
- **Sight:** 30

**Combat**
- **Soft:** 4.0 / 0.0
- **Hard:** 3.0 / 0.0
- **Fixed:** 12.0 / 12.0
- **Rotary:** 15.0 / 15.0
- **Drone:** 20.0 / 20.0
- **Surface:** 4.0 / 0.0
- **Civilian:** 2.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Aircraft carrier operations
- Air interception
- Air superiority patrol
- Radar detection
- Upgraded cruise missile compatibility

**Role**
- Carrier-based fleet air superiority.



### Stealth Air Superiority Fighter

- **Class:** Fixed
- **HP:** 56
- **Speed:** 19.20
- **Sight:** 30
- **Radius:** 960

**Combat**
- **Soft:** 8.0 / 0.0
- **Hard:** 7.0 / 0.0
- **Fixed:** 42.0 / 42.0
- **Rotary:** 30.0 / 30.0
- **Drone:** 50.0 / 50.0
- **Surface:** 5.0 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Stealth
- Reveal stealth aircraft
- Advanced radar
- Air interception
- Cruise missile compatibility

**Role**
- Advanced late-game air superiority.

**Weakness**
- High research, production and maintenance costs.



### Strike Fighter

- **Class:** Fixed
- **HP:** 40
- **Speed:** 14.40
- **Sight:** 30

**Combat**
- **Soft:** 8.0 / 0.0
- **Hard:** 8.0 / 0.0
- **Fixed:** 4.0 / 4.0
- **Rotary:** 6.0 / 6.0
- **Drone:** 12.0 / 12.0
- **Surface:** 4.0 / 0.0
- **Building:** 2.0 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Ground attack
- Air patrol
- Limited air-to-air combat
- Upgraded cruise missile compatibility

**Role**
- General-purpose offensive air support.



### Naval Strike Fighter

- **Class:** Fixed
- **HP:** 40
- **Speed:** 14.40
- **Sight:** 30

**Combat**
- **Soft:** 8.8 / 0.0
- **Hard:** 8.8 / 0.0
- **Fixed:** 4.0 / 4.0
- **Rotary:** 6.0 / 6.0
- **Drone:** 12.0 / 12.0
- **Surface:** 9.0 / 0.0
- **Building:** 2.0 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Aircraft carrier operations
- Ground attack
- Enhanced anti-ship attacks
- Air patrol
- Upgraded cruise missile compatibility

**Role**
- Carrier-based multirole strike aircraft.



### Stealth Strike Fighter

- **Class:** Fixed
- **HP:** 56
- **Speed:** 14.40
- **Sight:** 30
- **Radius:** 960

**Combat**
- **Soft:** 22.0 / 0.0
- **Hard:** 22.0 / 0.0
- **Fixed:** 14.0 / 14.0
- **Rotary:** 17.0 / 17.0
- **Drone:** 30.0 / 30.0
- **Surface:** 10.0 / 0.0
- **Building:** 3.0 / 0.0
- **Civilian:** 8.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Stealth
- Advanced ground attack
- Multirole combat
- Cruise missile compatibility
- Air patrol

**Role**
- Advanced late-game offensive aircraft.



### Unmanned Aerial Vehicle (Uav)

- **Class:** Drone
- **HP:** 4
- **Speed:** 6.00
- **Sight:** 60

**Combat**
- No direct combat damage.

**Terrain**
- Neutral

**Capabilities**
- Aerial reconnaissance
- Scout enemy formations
- Reveal stealth ground units
- Upgraded cruise missile compatibility
- Late-game stealth
- Late-game carrier operations

**Role**
- Persistent aerial intelligence gathering.

**Note**
- This is a reusable aircraft, not an expendable deployable drone.



## Heavy Aircraft



### Naval Patrol Aircraft

- **Class:** Fixed
- **HP:** 40
- **Speed:** 9.00
- **Sight:** 30

**Combat**
- **Surface:** 14.0 / 0.0
- **Sub:** 10.0 / 10.0

**Terrain**
- Neutral

**Capabilities**
- Long-range maritime patrol
- Radar detection
- Sonar detection
- Reveal stealth submarines
- Upgraded cruise missile compatibility

**Role**
- Long-range anti-ship and anti-submarine warfare.



### Airborne Warning And Control System (Awacs)

- **Class:** Fixed
- **HP:** 20
- **Speed:** 10.80
- **Sight:** 38
- **Radius:** 1800

**Combat**
- No direct combat damage.

**Terrain**
- Neutral

**Capabilities**
- Long-range airborne radar
- Early warning
- Airborne surveillance
- Upgraded stealth aircraft detection
- Upgraded scouting

**Role**
- Providing intelligence and airspace surveillance.



### Heavy Bomber

- **Class:** Fixed
- **HP:** 56
- **Speed:** 13.20
- **Sight:** 30

**Combat**
- **Soft:** 11.0 / 0.0
- **Hard:** 5.0 / 0.0
- **Surface:** 5.0 / 0.0
- **Building:** 10.0 / 0.0
- **Civilian:** 10.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Long-range strategic bombing
- Heavy infrastructure damage
- Upgraded cruise missile compatibility

**Role**
- Strategic bombardment of cities and infrastructure.

**Weakness**
- Vulnerable to fighter interception.



### Stealth Bomber

- **Class:** Fixed
- **HP:** 80
- **Speed:** 13.20
- **Sight:** 30
- **Radius:** 6000

**Combat**
- **Soft:** 22.0 / 0.0
- **Hard:** 12.0 / 0.0
- **Surface:** 10.0 / 0.0
- **Building:** 20.0 / 0.0
- **Civilian:** 14.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Stealth
- Very long-range strategic bombing
- Heavy infrastructure damage
- Cruise missile compatibility

**Role**
- Advanced strategic bombardment and power projection.



## Surface Naval Vessels



### Patrol Boat

- **Class:** Surface
- **HP:** 20
- **Speed:** 3.16
- **Sight:** 48
- **Range:** 42

**Combat**
- **Surface:** 4.0 / 4.0

**Terrain**
- High seas: -50% ATK

**Capabilities**
- Low radar signature
- Coastal patrol
- Rapid mobilisation
- Upgraded radar detection

**Role**
- Inexpensive coastal defence.

**Weakness**
- Ineffective against larger oceangoing warships.



### Corvette

- **Class:** Surface
- **HP:** 48
- **Speed:** 3.60
- **Sight:** 48
- **Range:** 60

**Combat**
- **Soft:** 3.0 / 0.0
- **Hard:** 2.0 / 0.0
- **Fixed:** 0.0 / 2.0
- **Rotary:** 0.0 / 3.0
- **Drone:** 0.0 / 5.0
- **Surface:** 11.0 / 11.0
- **Sub:** 8.0 / 8.0
- **Building:** 1.0 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Coastal bombardment
- Radar detection
- Sonar detection
- Anti-submarine warfare
- Upgraded stealth submarine detection
- Upgraded cruise missile compatibility

**Role**
- Affordable early-game naval warfare.



### Frigate

- **Class:** Surface
- **HP:** 56
- **Speed:** 4.20
- **Sight:** 48
- **Range:** 60

**Combat**
- **Soft:** 4.0 / 0.0
- **Hard:** 3.0 / 0.0
- **Fixed:** 12.0 / 12.0
- **Rotary:** 2.0 / 2.0
- **Missile:** 5.0 / 5.0
- **Surface:** 12.0 / 12.0
- **Sub:** 6.0 / 6.0
- **Building:** 2.0 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Naval area air defence
- Automatic aircraft engagement
- Missile interception
- Radar detection
- Coastal bombardment
- Upgraded stealth aircraft detection

**Role**
- Fleet air-defence escort and general naval support.



### Destroyer

- **Class:** Surface
- **HP:** 88
- **Speed:** 4.80
- **Sight:** 48
- **Range:** 60

**Combat**
- **Soft:** 4.0 / 0.0
- **Hard:** 4.0 / 0.0
- **Fixed:** 0.0 / 4.0
- **Rotary:** 0.0 / 4.0
- **Missile:** 0.0 / 2.0
- **Surface:** 18.0 / 18.0
- **Sub:** 13.0 / 13.0
- **Building:** 2.0 / 0.0
- **Civilian:** 4.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Anti-submarine warfare
- Reveal stealth submarines
- Radar detection
- Sonar detection
- Surface warfare
- Coastal bombardment
- Upgraded cruise missile compatibility

**Role**
- General-purpose fleet combat and submarine hunting.



### Cruiser

- **Class:** Surface
- **HP:** 100
- **Speed:** 5.40
- **Sight:** 48
- **Range:** 90

**Combat**
- **Soft:** 6.0 / 0.0
- **Hard:** 4.0 / 0.0
- **Fixed:** 4.0 / 4.0
- **Rotary:** 6.0 / 6.0
- **Missile:** 2.0 / 2.0
- **Surface:** 22.0 / 22.0
- **Sub:** 4.0 / 4.0
- **Building:** 3.0 / 0.0
- **Civilian:** 6.0 / 0.0

**Terrain**
- Neutral

**Capabilities**
- Long-range surface warfare
- Heavy coastal bombardment
- Radar detection
- Area air defence
- Upgraded cruise missile compatibility

**Role**
- Heavy surface combatant and fleet fire support.

**Weakness**
- Relatively poor anti-submarine capabilities.



### Aircraft Carrier

- **Class:** Surface
- **HP:** 200
- **Speed:** 3.60
- **Sight:** 48

**Combat**
- **Fixed:** 4.0 / 4.0
- **Rotary:** 8.0 / 8.0
- **Missile:** 6.0 / 6.0
- **Surface:** 2.0 / 2.0
- **Sub:** 4.0 / 4.0

**Terrain**
- Neutral

**Capabilities**
- Mobile naval airbase
- Carrier-compatible aircraft operations
- Helicopter operations
- Aircraft storage
- Aircraft refuelling
- Increasing aircraft capacity through research
- Radar detection
- Limited air and missile defence

**Role**
- Naval aviation and overseas power projection.

**Weakness**
- Requires escort ships for effective protection.



### Helicopter Carrier

- **Class:** Surface
- **HP:** 60
- **Speed:** 3.60
- **Sight:** 48

**Combat**
- **Fixed:** 0.0 / 4.0
- **Rotary:** 0.0 / 4.0
- **Missile:** 0.0 / 3.0
- **Surface:** 4.0 / 4.0
- **Sub:** 4.0 / 4.0

**Terrain**
- Neutral

**Capabilities**
- Mobile helicopter base
- Helicopter storage
- Helicopter refuelling
- Upgraded aircraft capacity
- Upgraded radar
- Upgraded air defence

**Role**
- Maritime helicopter support and fleet aviation.



## Submarines



### Attack Submarine

- **Class:** Sub
- **HP:** 40
- **Speed:** 4.20
- **Sight:** 30
- **Range:** 60

**Combat**
- **Surface:** 16.0 / 16.0
- **Sub:** 10.0 / 10.0

**Terrain**
- High seas:      +25% ATK
- Coastal waters: -25% ATK
- Coastal waters: -50% effective maximum HP

**Capabilities**
- Stealth
- Reveal stealth submarines
- Radar detection
- Sonar detection
- Anti-ship warfare
- Anti-submarine warfare
- Upgraded cruise missile compatibility

**Role**
- Deep-water naval interception and ambushes.

**Weakness**
- Vulnerable in shallow coastal waters.



### Ballistic Missile Submarine

- **Class:** Sub
- **HP:** 60
- **Speed:** 4.20
- **Sight:** 30
- **Range:** 60

**Combat**
- **Surface:** 8.0 / 8.0
- **Sub:** 8.0 / 8.0

**Terrain**
- Coastal waters: -50% ATK

**Capabilities**
- Stealth
- Strategic missile launch platform
- Radar detection
- Sonar detection
- Concealed strategic deterrence

**Role**
- Strategic weapons deployment.

**Weakness**
- Direct naval combat against specialised warships.



## Combat and operational rules

The following source material is proposed design, not verified or implemented gameplay.

10. GENERAL COMBAT MECHANICS


### Target Classification


Every unit belongs to a primary target class.

Combat damage is determined by the attacking unit's strength
against the defending unit's target class.

Example:

A Tank Destroyer has:
Soft attack: 6
Hard attack: 22

It therefore performs significantly better against armoured
vehicles than against infantry.

Mixed formations distribute incoming damage according to
their composition and applicable target classifications.



### Attack And Defence


Attack strength is used when initiating combat.

Defence strength is used when responding to an attack.

A unit may be considerably stronger in one role than the other.

Example:

National Guard:
Soft ATK: 3.0
Soft DEF: 5.2

Special Forces:
Soft ATK: 13.0
Soft DEF: 8.6

National Guard is primarily defensive.
Special Forces are primarily offensive.



### Health And Combat Effectiveness


Maximum HP determines how much damage a unit can absorb.

Proposed health-based effectiveness formula:

HealthRatio = CurrentHP / MaximumHP

CombatEfficiency = 0.25 + (0.75 * HealthRatio)

EffectiveStrength = BaseStrength * CombatEfficiency

Examples:

100% HP = 100.00% combat effectiveness
75% HP =  81.25% combat effectiveness
50% HP =  62.50% combat effectiveness
25% HP =  43.75% combat effectiveness

At zero HP the unit is destroyed.

Damaged units remain operational but gradually lose combat
effectiveness.



### Terrain System


Supported land terrain:
Plains
Urban
Forest
Mountain
Desert
Jungle
Tundra

Supported naval terrain:
Coastal waters
High seas

Terrain can independently modify:
Offensive combat strength
Defensive combat strength
Movement speed
Effective maximum HP
Visual detection

Terrain modifiers apply to individual units, not indiscriminately
to the entire formation.

Example:

A mixed formation contains:
1 Main Battle Tank
1 Mountain Infantry

In mountainous terrain:
Main Battle Tank receives -50% ATK.
Mountain Infantry receives +50% DEF.

Each unit calculates its modifiers independently.



### Combat Modifier Calculation


Proposed calculation:

EffectiveCombatStrength =
BaseCombatStrength
* HealthEfficiency
* TerrainModifier
* ResearchModifier
* StackingEfficiency
* SupplyEfficiency

Example:

Main Battle Tank attacking hard targets in plains:

Base attack:      16
Terrain bonus:    +50%
Health:           100%
Other modifiers: Neutral

Effective attack = 16 * 1.50
= 24



### Entrenchment


Ground formations can become entrenched when stationary at
defensible province centres.

Entrenchment reduces incoming damage.

Proposed levels:

Level 0:  0% damage reduction
Level 1: 10% damage reduction
Level 2: 20% damage reduction
Level 3: 30% damage reduction
Level 4: 40% damage reduction
Level 5: 50% damage reduction

Entrenchment increases over time.

Moving removes accumulated temporary entrenchment.

Permanent fortifications can provide additional defensive
protection.



### Ranged Combat


Ranged units can attack enemies without entering ordinary
close-combat engagement.

A ranged attack does not trigger ordinary melee retaliation
unless the defending unit can independently engage the attacker.

Artillery:
Towed Artillery
Mobile Artillery
Multiple Rocket Launcher

Naval bombardment:
Corvette
Frigate
Destroyer
Cruiser

The attacker must have sufficient range and valid targeting
information.



### Army Stacking


Units may be combined into formations.

Their combat capabilities are combined while retaining their
individual characteristics.

Recommended efficient formation sizes:

Ground formations: 10 units
Air formations:     5 units
Naval formations:   5 units

Proposed stacking penalty:

Within limit: 100% efficiency

Above limit:
Efficiency = EfficientStackLimit / ActualStackSize

Example:

10 ground units = 100% efficiency
12 ground units =  83% efficiency
15 ground units =  67% efficiency
20 ground units =  50% efficiency

Stacking penalties prevent unlimited concentration of units.

Mixed formations should benefit from complementary capabilities
rather than simply increasing raw unit counts.

Formation movement speed is determined by its slowest member.



### Territory Capture


Only units with the Capture Territory capability can change
ownership of provinces and cities.

Capture-capable units:

Motorized Infantry
Mechanized Infantry
Naval Infantry
Airmobile Infantry
National Guard
Mountain Infantry

Armour, artillery, aircraft, naval vessels and special forces
cannot independently capture territory.

A formation containing at least one surviving capture-capable
unit can capture territory.



### Visual Detection


Every unit has a visual sight radius.

Enemy units within this radius are visible unless protected
by applicable stealth capabilities.

Visual contact can reveal:
Unit position
Movement direction
Formation presence

Scouting capabilities can additionally reveal:
Exact unit composition
Unit count
Unit classification
Current health

Terrain may reduce visual detection radius.



### Radar


Radar detection is independent of visual detection.

Radar-equipped units can detect compatible target signatures
beyond ordinary visual range.

Radar signatures:

None
Low
High

Radar contacts do not automatically reveal exact composition.

Radar detection may reveal:
Approximate position
General target classification
Movement direction

Different radar systems can detect:
Ground units
Fixed-wing aircraft
Rotary-wing aircraft
Surface vessels
Missiles

Radar systems require individually configured detection ranges
and supported target classifications.



### Sonar


Sonar provides underwater detection.

Sonar-equipped units may detect submarines beyond normal
visual sight.

Submarine detection depends on:
Sonar range
Submarine stealth
Terrain
Applicable research upgrades

Sonar detection does not automatically grant attack range.



### Stealth


Stealth units remain concealed from ordinary detection systems
unless an opposing unit possesses compatible stealth detection.

Stealth classifications:

Ground stealth
Aircraft stealth
Submarine stealth

Stealth can be temporarily lost when a unit attacks.

Stealth detection does not automatically grant attack range.



### Air Defence


Air defence units possess two independent engagement modes:

Point defence
Area defence

Point defence:
Responds when the formation containing the air defence unit
is directly attacked.

Area defence:
Automatically engages eligible hostile aircraft entering
the configured engagement radius.

Different air defence units specialise in different targets.

Mobile Anti-Air:
Helicopters
Drones
Fixed-wing aircraft

Mobile SAM:
Fixed-wing aircraft
Limited missile interception

Theater Defence:
Missiles
Limited fixed-wing aircraft interception

Frigate:
Fixed-wing aircraft
Helicopters
Missiles

Engagement cooldowns prevent continuous instantaneous attacks.



### Air Operations


Aircraft require an appropriate operational base.

Supported bases:
Airbases
Airfields
Aircraft carriers
Helicopter carriers

Aircraft operational states:

Grounded
Taking off
Travelling
Patrolling
Engaging
Returning
Refuelling
Repositioning

Aircraft must remain within their operational radius unless
performing a valid repositioning operation.

Aircraft periodically return to their base for refuelling.

Destruction of an operational base forces affected aircraft
to seek an alternative valid base where possible.

Carrier operations require explicit compatibility.



### Airlift And Air Assault


Strategic airlift:
Transfers compatible ground units between suitable airbases.

Air assault:
Transfers compatible ground units directly to a valid
destination within their assault radius.

Airlift and air assault are separate capabilities.

Ordinary armoured vehicles cannot automatically perform
either operation.

Transported units may become vulnerable to interception
during their movement.



### Amphibious Operations


Ordinary ground units must use valid embarkation and
disembarkation locations.

While transported by sea, they use transport-specific naval
movement and vulnerability characteristics.

Amphibious units may embark and disembark at suitable
coastal locations without developed naval infrastructure.

Amphibious-capable units:

Naval Infantry
Amphibious Combat Vehicle
Upgraded Special Forces

Transporting an army across water should require naval
protection when operating in contested waters.



### Research And Unit Progression


Each unit type can possess multiple research tiers.

Research may improve:
Maximum HP
Offensive combat strength
Defensive combat strength
Movement speed
Attack range
Operational radius
Visual sight
Radar range
Sonar range
Terrain modifiers
Special capabilities

Suggested progression:

Tier 1: Initial conventional equipment
Tier 2: Improved conventional equipment
Tier 3: Modern equipment
Tier 4: Advanced modern equipment
Tier 5: Next-generation equipment

Research should strengthen the unit's intended role rather
than eliminate all of its weaknesses.

Example:

Tank Destroyer upgrades should primarily improve:
Anti-armour damage
Mobility
Survivability

They should not turn Tank Destroyers into superior
anti-infantry or anti-aircraft units.



### Military Doctrines


Optional military doctrines:

Western doctrine
Eastern doctrine
European doctrine

Doctrines may modify:
Research availability
Research cost
Production cost
Combat strength
Movement speed
Unit survivability

Doctrines should promote different army compositions without
creating a universally superior doctrine.



### Supply And Logistics


Units may require:
Fuel
Supplies
Ammunition
Maintenance
Manpower

Proposed supply efficiency:

Fully supplied: 100%
Limited supply:  80%
Low supply:      60%
Critical supply: 40%
Isolated:        25%

Supply conditions can affect:
Combat efficiency
Movement speed
Health recovery
Operational endurance

Ground units should recover more effectively in friendly
territory than in hostile territory.



### Unit Design And Balance Principles


Every unit must have a meaningful battlefield role.

More expensive units must not automatically be superior
against every target classification.

Infantry:
Territory capture and occupation.

Armour:
Direct combat and damage absorption.

Artillery:
Long-range ground bombardment.

Anti-air:
Protection against aerial threats.

Reconnaissance:
Detection and intelligence.

Helicopters:
Specialised tactical ground attacks.

Fighters:
Air superiority.

Strike aircraft:
Offensive air support.

Bombers:
Strategic bombardment.

Frigates:
Naval air defence.

Destroyers:
Anti-submarine and general naval warfare.

Cruisers:
Heavy surface warfare.

Submarines:
Concealed naval interception.

Carriers:
Mobile aviation infrastructure.

Effective armies should consist of complementary unit types.

Every specialised unit should possess meaningful counters.

Research should preserve specialisation.

Combat outcomes should depend on:
Army composition
Terrain
Intelligence
Positioning
Health
Logistics
Research
Numerical strength

Raw unit count alone should never determine combat outcomes.


END OF MILITARY UNIT DATABASE

## Implementation status and unresolved decisions

The playable game does not yet implement this complete 43-type military system. Existing infantry and limited legacy mechanics are separate from this proposed catalogue.

Do not invent unspecified values or behavior. Decisions still needed include distance/time units; sensor ranges and cooldowns; omitted aircraft radii; damage-to-HP conversion and mixed-formation allocation; simultaneous resolution; research costs and tier modifiers; production, supply, morale, doctrine and logistics rules; and coastal submarine maximum-HP transitions. Preserve the supplied values and capability notes when implementing data-driven definitions.
