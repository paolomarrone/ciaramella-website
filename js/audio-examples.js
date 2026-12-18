// Listening versions of the compiler examples.
export const sample_hold = `y = sample_hold(x, period, bypass) {
    y = if (bypass < 0.5) {
        previous = delay1(y)
        left = delay1(next)
        y, next = if (left < 1) {
            y = x
            next = period - 1
        } else {
            y = previous
            next = left - 1
        }
        @next = 0
        @y = 0
    } else {
        y = x
    }
}`

function rc(name, voltage) {
  return `include <wdf.crm>

y = ${name}(x, cutoff) {
    fc = 80 * pow(100, cutoff)
    C = 1e-6
    R = 1 / (6.283185307179586 * fc * C)

    bR, RR = wdf_resistor(aR, R)
    bC, RC = wdf_capacitor(aC, C)
    bV = wdf_voltage_source_root(aV, x)
    aV, aR, aC, _ = wdf_3port_series(bV, bR, bC, RR, RC)
    @aC = 0
    y = ${voltage}
}`
}

export const rc_lowpass = rc('rc_lowpass', '0.5 * (aC + bC)')
export const rc_highpass = rc('rc_highpass', '-0.5 * (aR + bR)')

export const rc_lowpass3 = `${rc_lowpass}

y = rc_lowpass3(x, cutoff) {
    a = rc_lowpass(x, cutoff)
    b = rc_lowpass(a, cutoff)
    y = rc_lowpass(b, cutoff)
}`

export const rl_split = `include <wdf.crm>

low, high = rl_split(x, cutoff) {
    fc = 80 * pow(100, cutoff)
    R = 1000
    L = R / (6.283185307179586 * fc)

    bR, RR = wdf_resistor(aR, R)
    bL, RL = wdf_inductor(aL, L)
    bV = wdf_voltage_source_root(aV, x)
    aV, aR, aL, _ = wdf_3port_series(bV, bR, bL, RR, RL)
    @aL = 0

    low = -0.5 * (aR + bR)
    high = -0.5 * (aL + bL)
}`
