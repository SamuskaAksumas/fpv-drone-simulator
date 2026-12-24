# Flight model

The model represents a 5-inch freestyle quad: 735 g, 2207 motors, 51433 props and a 6S 1300 mAh battery. It runs at 4 kHz in `game/js/physics.js`, independent of the frame rate.

## Chain of effects

1. **Battery:** open-circuit voltage by charge, minus the voltage lost across its internal resistance.
2. **Motor:** speed constant, winding resistance, idle current and rotor inertia.
3. **Rotor** (`rotor.js`): thrust and torque from blade-element tables, with an inflow that needs time to build up.
4. **Air effects:** vortex ring state, propwash from the quad's own wake, ground effect, wind and gusts, body drag.
5. **Flight controller** (`fc.js`): gyro filters, PID with D-min and I-term relax, feedforward, airmode mixer and Actual Rates, modelled on Betaflight 4.5 defaults.
6. **Collisions:** contact against the map's triangles.

## Compared with bench data

A published test of a 2207 1950KV motor with a 51433 prop
([source](https://firstquadcopter.com/reviews/skystars-koko-2207-1950kv-review/)):

|                       | Model      | Bench      |
| --------------------- | ---------- | ---------- |
| Full throttle, thrust | 1349 g     | 1359 g     |
| Full throttle, speed  | 31,162 rpm | 31,268 rpm |
| Half throttle, thrust | 448 g      | 497 g      |
| Half throttle, speed  | 17,953 rpm | 18,301 rpm |

## Other results

These come from the model alone and have not been compared with flight logs.

|                                                        | Model           |
| ------------------------------------------------------ | --------------- |
| Hover throttle                                         | 25.5 %          |
| 0 to 100 km/h, straight up                             | 0.56 s          |
| Level top speed                                        | 182 km/h        |
| Roll / pitch / yaw, time to 90 % of the commanded rate | 43 / 50 / 52 ms |
| Ground effect at 5 cm                                  | +34 % thrust    |

Run `npm run physics-report` to print them all.

## References

- [NeuroBEM: Hybrid Aerodynamic Quadrotor Model](https://arxiv.org/abs/2106.08015)
- [Johnson, NASA TP-2005-213477](https://rotorcraft.arc.nasa.gov/Publications/files/Johnson%20TP-2005-213477.pdf), vortex ring state
- [Betaflight](https://github.com/betaflight/betaflight)
