import { useId } from 'react'
import type { Outfit } from '../../store/profile'
import { traits, type Coat, type CatPose } from './poses'

const colors = {
  Tuxedo: ['#494457', '#24212f', '#1f1a2a', '#99613a'],
  Tabby: ['#f7d9ad', '#c9976b', '#956045', '#927041'],
  Panda: ['#fffef8', '#f4e5d4', '#363344', '#a06549'],
  Ginger: ['#ffc45f', '#f58b31', '#cb5822', '#b05d28'],
}
const milk = '#fff7e8',
  ink = '#38242a'
type Props = { coat: Coat; pose: CatPose; outfit?: Outfit; happy: boolean }

export function CatIllustration({ coat, pose, outfit, happy }: Props) {
  const uid = useId()
  const fill = (name: string) => 'url(#' + uid + name + ')'
  const [light, dark, stripe, iris] = colors[coat]
  const { side, tilt, rest, sleep, paw, ear } = traits[coat]
  const tux = coat === 'Tuxedo',
    panda = coat === 'Panda',
    ginger = coat === 'Ginger'
  const striped = !tux && !panda
  const asleep = pose === 'sleeping',
    low = pose === 'resting' || asleep
  const smile = happy && !asleep
  const faceX = 120 - (low ? side * (asleep ? 32 : 21) : 0)
  const faceY = asleep ? 118 : low ? 109 : 77
  const angle = -(asleep ? sleep : low ? rest : tilt)
  const edge = tux ? '#201c29' : panda ? '#443841' : ginger ? '#813f23' : '#694535'
  const earColor = panda ? stripe : fill('fur')
  const glove = panda ? stripe : milk
  const ribbon = outfit?.collar
  const sides = [-1, 1]
  const tail = asleep
    ? 'M183 159 C218 156 222 184 181 184 Q149 184 118 180'
    : low
      ? 'M166 144 C226 131 233 189 190 184'
      : tux
        ? 'M155 170 C220 182 173 106 213 106'
        : panda
          ? 'M154 170 Q194 187 201 147 Q205 129 219 129'
          : ginger
            ? 'M163 168 C215 158 169 86 206 86 Q221 88 216 102'
            : 'M161 167 Q186 199 204 161 Q213 145 218 158'
  const accessory = outfit?.accessory
  const drawTail = (
    <g transform={side === 1 ? undefined : 'translate(240 0) scale(-1 1)'}>
      <g className="pet-tail" fill="none">
        <path d={tail} stroke={edge} strokeWidth="26" />
        <path d={tail} stroke={panda ? stripe : dark} strokeWidth="20" />
        {striped && (
          <path
            d={tail}
            pathLength="100"
            stroke={stripe}
            strokeLinecap="butt"
            strokeDasharray="9 16"
            strokeDashoffset="-9"
            strokeWidth="20"
          />
        )}
        <path
          d={tail}
          pathLength="100"
          stroke={coat === 'Tabby' ? stripe : milk}
          strokeDasharray="15 100"
          strokeDashoffset="-85"
          strokeWidth="20"
        />
      </g>
    </g>
  )
  return (
    <svg
      className="cat-drawing"
      aria-hidden="true"
      viewBox="0 0 240 204"
      fill={fill('fur')}
      stroke={edge}
      strokeWidth="3.2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <linearGradient id={uid + 'fur'} x2="0" y2="1">
          <stop stopColor={light} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <linearGradient id={uid + 'eye'} x2="0" y2="1">
          <stop stopColor="#271e27" />
          <stop offset=".55" stopColor="#33212a" />
          <stop offset="1" stopColor={iris} />
        </linearGradient>
        <radialGradient id={uid + 'blush'}>
          <stop stopColor="#ff8894" stopOpacity=".83" />
          <stop offset="1" stopColor="#ff8091" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="120" cy="188" rx={low ? 98 : 75} ry="8" stroke="none" fill="#512e26" opacity=".14" />
      {!asleep && drawTail}
      <g className="kitty-breath">
        {low ? (
          <g transform={side === 1 ? undefined : 'translate(240 0) scale(-1 1)'}>
            <path d="M76 175 Q53 96 151 101 C205 96 217 136 204 166 Q201 183 163 182 L107 182Z" />
            {striped && (
              <path d="M163 103 Q167 154 175 104 L187 109 Q185 158 195 116" fill={stripe} stroke="none" />
            )}
            {panda && <path d="M163 102 Q159 130 203 142 Q206 114 178 105" fill={stripe} stroke="none" />}
            <ellipse cx="177" cy="171" rx="22" ry="12" fill={glove} />
          </g>
        ) : (
          <>
            <path d="M80 118 Q48 155 71 176 Q99 191 120 181 Q165 193 177 161 Q180 144 159 117 Q130 82 80 118Z" />
            <path d="M91 120 Q83 152 120 170 Q157 150 150 120Z" fill={milk} stroke="none" />
            {sides.map((s) => (
              <g key={s} transform={`translate(120 0) scale(${s} 1)`}>
                <ellipse cx="43" cy="176" rx="16" ry="10" fill={glove} />
                <path d="M5 155 L7 177 Q18 188 31 177 L37 143" strokeWidth="2.5" />
                {striped && <path d="M34 148 Q9 147 33 155 M32 158 Q9 157 31 165" stroke="none" fill={stripe} />}
              </g>
            ))}
          </>
        )}
        {ribbon && ribbon !== 'No collar' && !asleep && (
          <g transform={`translate(${faceX} ${low ? 161 : 125})`}>
            <path
              d="M-32 -6 Q0 1 32 -6 L30 4 Q0 13 -30 4Z"
              fill={ribbon === 'Rose' ? '#f989a5' : ribbon === 'Sage' ? '#7cc6aa' : '#ee9237'}
              strokeWidth="2"
            />
            <circle cy="11" r="8" fill="#ffc34c" strokeWidth="2" />
            <circle cx="-2" cy="9" r="2.3" stroke="none" fill="#fff3bc" />
            <path d="M0 15v3" strokeWidth="2" />
          </g>
        )}
      </g>
      <g transform={`translate(${faceX} ${faceY}) rotate(${angle}) scale(${asleep ? 0.91 : 1})`}>
        <g className="kitty-face">
          {sides.map((s) => (
            <g key={s} transform={`scale(${s} 1) rotate(${ear} 45 -30)`}>
              <path d="M20 -42 Q39 -69 55 -68 Q66 -65 61 -16" fill={earColor} />
              <path d="M32 -39 Q49 -61 53 -59 Q58 -56 55 -28" fill="#ffadad" stroke="none" />
            </g>
          ))}
          <path d="M-60 -26 Q-67 -13 -67 -3 L-72 4 L-68 6 L-72 13 L-66 13 C-58 66 58 66 66 13 L72 13 L68 6 L72 0 L67 -3 Q66 -18 59 -27 Q39 -50 0 -50 Q-39 -50 -60 -26Z" />
          {tux && (
            <path
              d="M0 -15 C-6 -1 -5 11 -21 15 C-53 21 -23 50 0 50 C23 50 53 21 21 15 C5 11 6 -1 0 -15"
              stroke="none"
              fill={milk}
            />
          )}
          {panda && (
            <path
              d="M-63 -17 Q-53 -42 -27 -44 Q-21 -20 -63 -17 M11 -48 Q51 -43 63 -18 Q14 -6 11 -48"
              fill={stripe}
              stroke="none"
            />
          )}
          {striped && (
            <>
              <path d="M0 -6 Q-6 10 -36 17 Q-53 37 0 51 Q53 37 36 17 Q6 10 0 -6" fill={milk} stroke="none" />
              <path
                d="M-5 -48 Q0 -7 5 -48 M-23 -45 Q-9 -6 -13 -47 M23 -45 Q9 -6 13 -47"
                fill={stripe}
                stroke="none"
              />
            </>
          )}
          {sides.map((s) => (
            <g key={s} transform={`translate(${s * 28} 3)`}>
              {striped && (
                <path
                  transform={`scale(${s} 1)`}
                  d="M37 -11 Q4 -6 38 -3 M37 4 Q7 5 36 12"
                  stroke="none"
                  fill={stripe}
                />
              )}
              <ellipse cx={s * 12} cy="17" rx="17" ry="9" fill={fill('blush')} stroke="none" />
              <path d={`M${s * 10} 15l-2 4m7 -4l-2 4`} stroke="#ffb2a3" strokeWidth="2" />
              {asleep || smile ? (
                <path
                  d={asleep ? 'M-12 0 Q0 11 12 0' : 'M-12 3 Q0 -11 12 3'}
                  stroke={tux ? milk : ink}
                  strokeWidth="4"
                  fill="none"
                />
              ) : (
                <g className="kitty-blink" transform={low ? 'scale(1 .84)' : undefined}>
                  <ellipse rx="15" ry="17" fill={fill('eye')} stroke={tux ? milk : ink} strokeWidth="2.4" />
                  <ellipse rx="11" ry="12" cy="-2" fill="#211923" stroke="none" />
                  <circle cx="-5" cy="-7" r="5.3" stroke="none" fill="white" />
                  <circle cx="6" cy="1" r="2.5" stroke="none" fill="white" />
                  <path d="M0 12q5 0 7 -4" stroke="#ffdcad" strokeWidth="2" fill="none" />
                </g>
              )}
              <path
                d={`M${s * 23} 13l${s * 27} -4 M${s * 22} 18l${s * 26} 5`}
                stroke={tux ? milk : ink}
                strokeWidth="2"
              />
            </g>
          ))}
          <path d="M-5 10 Q0 7 5 10 Q6 12 0 16 Q-6 12 -5 10" fill="#fc9296" stroke={ink} strokeWidth="2" />
          {(smile || (ginger && !low)) && (
            <path d="M-7 21 Q0 42 7 21" fill="#ff8887" stroke={ink} strokeWidth="2.5" />
          )}
          <path d="M0 16 Q-5 25 -11 19 M0 16 Q5 25 11 19" stroke={ink} strokeWidth="2.9" fill="none" />
          {accessory === 'Glasses' && (
            <g fill="#fff3dd19" stroke="#9e5d2a" strokeWidth="4">
              <path d="M-7 2Q0 -3 7 2" fill="none" />
              <circle cx="-28" cy="3" r="21" />
              <circle cx="28" cy="3" r="21" />
            </g>
          )}
          {accessory === 'Headphones' && (
            <g fill="#9384c5" stroke="#383452">
              <path d="M-68 -3 C-67 -79 67 -79 68 -3" strokeWidth="7" fill="none" />
              {sides.map((s) => (
                <rect key={s} x={s * 68 - 8} y="-14" width="16" height="36" rx="7" />
              ))}
            </g>
          )}
          {accessory === 'Crown' && (
            <g transform="translate(0 -46) rotate(7)" stroke="#a2631a" strokeWidth="2.4">
              <path d="M-15 3L-19 -17L-9 -10L0 -23L9 -10L19 -17L15 3Z" fill="#ffcc54" />
              <circle cy="-6" r="3.2" fill="#ed7184" stroke="none" />
            </g>
          )}
        </g>
      </g>
      {sides.map((s) => (
        <g
          key={s}
          transform={`translate(${faceX + s * (low ? 23 : 17) + (paw === s && !low ? 8 * s : 0)} ${low ? 179 + (paw === s ? 5 : 0) : 181 - (paw === s && ginger ? 22 : 0)})`}
        >
          <path d="M-15 1C-15 -15 15 -15 15 1Q14 10 0 10Q-14 10 -15 1Z" fill={glove} />
          {paw === s && ginger && !low ? (
            <g fill="#ffa0a7" stroke="none">
              <ellipse cy="2" rx="6" ry="4" />
              {[-7, 0, 7].map((x) => (
                <circle key={x} cx={x} cy="-4" r="2.5" />
              ))}
            </g>
          ) : (
            <path
              d="M-5 9q-1 -3 1 -6M5 9q1 -3 -1 -6"
              stroke={panda ? '#a298aa' : edge}
              strokeWidth="1.7"
              fill="none"
            />
          )}
        </g>
      ))}
      {asleep && drawTail}
      {outfit?.effect === 'Stardust' && (
        <g className="kitty-stars" fill="#ffcd52" stroke="#bf7622" strokeWidth="1.6">
          {[
            [28, 115],
            [201, 49],
            [211, 146],
            [49, 37],
          ].map(([x, y]) => (
            <path key={x} transform={`translate(${x} ${y})`} d="M0 -10Q2 0 8 0Q2 0 0 10Q-2 0 -8 0Q-2 0 0 -10" />
          ))}
        </g>
      )}
    </svg>
  )
}
