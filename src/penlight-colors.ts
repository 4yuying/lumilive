// The room protocol sends one RGB colour. The default also has a violet
// tip and a blue collar on the close-up model.
export const stickColors = {
  藍紫: '#8473ff',
  冰藍: '#66dbff',
  月白: '#ffffff',
  紫羅蘭: '#b696ff',
  櫻花粉: '#ff79ad',
  薄荷綠: '#73f7ce',
  琥珀黃: '#ffc867',
}
export const blueEnd = '#338dff'
export const violetEnd = '#ae59ff'

// Use the same distribution in the floor seats and the upper tiers.
const house = [blueEnd, '#5366ff', '#679fff', '#36beff', stickColors.藍紫, '#804bff', violetEnd, '#be84ff']
export const houseColor = (seed: number) => house[Math.floor(seed * house.length)]
