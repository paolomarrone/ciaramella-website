function loop(id, title, artist, source, license) {
  const url = new URL(`../assets/audio/${id}.mp3`, import.meta.url)
  return { id, title, artist, source, license, url }
}

const cc0 = ['CC0', 'https://creativecommons.org/publicdomain/zero/1.0/']
const by4 = ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/']
const by3 = ['CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/']
const polygondwanaland = ['Polygondwanaland', 'https://kinggizzardandthelizardwizard.com/polygondwanaland']

export const loopGroups = {
  'Isolated tracks': [
    loop('guitar-di', 'Guitar DI · P90', 'loudernoises',
      'https://freesound.org/people/loudernoises/sounds/453384/', cc0),
    loop('bass', 'Bass · 115 BPM', 'Sadiquecat',
      'https://freesound.org/people/Sadiquecat/sounds/734950/', cc0),
    loop('drums-128', 'Drums · 128 BPM', 'eardeer',
      'https://freesound.org/people/eardeer/sounds/426040/', by4),
    loop('drums', 'Drums · 98 BPM', 'djericmark',
      'https://freesound.org/people/djericmark/sounds/724955/', cc0),
    loop('vocal', 'Solo vocal', 'robgrace',
      'https://freesound.org/people/robgrace/sounds/259195/', by4),
    loop('beatbox', 'Beatbox & harmonies', 'Mattc90',
      'https://freesound.org/people/Mattc90/sounds/203977/', cc0)
  ],
  'Rock': [
    loop('sky-guide', 'Sky Guide', 'Cloudkicker',
      'https://cloudkicker.bandcamp.com/track/sky-guide-2', by4),
    loop('the-fourth-colour', 'The Fourth Colour', 'King Gizzard & The Lizard Wizard',
      'https://commons.wikimedia.org/wiki/File:The_Fourth_Colour.mp3', polygondwanaland),
    loop('crumbling-castle', 'Crumbling Castle', 'King Gizzard & The Lizard Wizard',
      'https://commons.wikimedia.org/wiki/File:Crumbling_Castle.mp3', polygondwanaland),
    loop('just-a-blip', 'Just A Blip', 'Andy G. Cohen',
      'https://freemusicarchive.org/music/Andy_G_Cohen/Through_The_Lens/Andy_G_Cohen_-_Just_A_Blip/', by4),
    loop('no-02', 'No.02', 'Room For A Ghost',
      'https://freemusicarchive.org/music/Room_For_A_Ghost/3_Song_EP/room_for_a_ghost_-__No02/', by3),
    loop('blazing-day', 'Blazing Day', 'Cullah',
      'https://freemusicarchive.org/music/MC_Cullah/Cullahnary_School/13_-_Blazing_Day/', by4)
  ],
  'Electronic & chiptune': [
    loop('space-blockbuster', 'Space Blockbuster', 'Soulbringer',
      'https://freemusicarchive.org/music/Soulbringer/Soulbringer/Soulbringer_-_Space_Blockbuster/', by4),
    loop('unity', 'Unity', 'TheFatRat',
      'https://www.newgrounds.com/audio/listen/621134', by3),
    loop('korobeiniki', 'Korobeiniki', 'elBaygo',
      'https://freesound.org/people/elBaygo/sounds/789204/', cc0),
    loop('the-boss', 'The Boss', 'Multifaros',
      'https://freemusicarchive.org/music/Multifaros/The_Factory/The_Boss/',
      ['CC BY 3.0 US', 'https://creativecommons.org/licenses/by/3.0/us/'])
  ],
  'Jazz, funk & dub': [
    loop('preachin-dem-blues', 'Preachin’ Dem Blues', 'The Good Lawdz',
      'https://freemusicarchive.org/music/The_Good_Lawdz/A_Lil_Sumthin_Sumthin/The_Good_Lawdz_-_A_Lil_Sumthin_Sumthin_-_09_Preachin_Dem_Blues/',
      ['CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/']),
    loop('virrey-trefusis', 'Virrey Trefusis', 'Sumeritae',
      'https://freemusicarchive.org/music/Sumeritae/Belleza_Anatomia/Sumeritae_-_05_-_Virrey_Trefusis/',
      ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/']),
    loop('walk-in-forest', 'Walk In Forest', 'DuBoLoGy',
      'https://freemusicarchive.org/music/DuBoLoGy/Dub_Lab/6_-_DuBoLoGy_-_Walk_In_Forest/', by3)
  ],
  'Acoustic & classical': [
    loop('julia-delaney', 'Julia Delaney', 'Sláinte',
      'https://freemusicarchive.org/music/Slinte/Slinte/slinte_-_10_-_julia_delaney/',
      ['CC BY-SA 3.0 US', 'https://creativecommons.org/licenses/by-sa/3.0/us/']),
    loop('summer-presto', 'L’estate · Presto', 'The Modena Chamber Orchestra',
      'https://commons.wikimedia.org/wiki/File:The_Modena_Chamber_Orchestra_-_Vivaldi%27s_Summer,_RV_315_-_III._Presto.ogg',
      ['Public domain', 'https://creativecommons.org/publicdomain/mark/1.0/']),
    loop('william-tell', 'William Tell', 'U.S. Marine Band',
      'https://commons.wikimedia.org/wiki/File:Gioachino_Rossini,_William_Tell_Overture_(military_band_version,_2000).ogg',
      ['Public domain', 'https://commons.wikimedia.org/wiki/File:Gioachino_Rossini,_William_Tell_Overture_(military_band_version,_2000).ogg#Licensing'])
  ]
}

export const loops = new Map(Object.values(loopGroups).flat().map(track => [track.id, track]))

export function fillLoops(select) {
  for (const [label, tracks] of Object.entries(loopGroups)) {
    const group = document.createElement('optgroup')
    group.label = label
    for (const { id, title, artist } of tracks) {
      const option = new Option(title, id)
      option.title = artist
      group.append(option)
    }
    select.append(group)
  }
}
