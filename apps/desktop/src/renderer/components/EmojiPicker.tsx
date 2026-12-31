import EmojiPicker, { Categories, EmojiStyle, SkinTonePickerLocation, SuggestionMode, Theme } from "emoji-picker-react";
import { loadTheme, resolvedTheme, useTheme } from "../lib/theme";

export const EMOJI_CATEGORIES = [
  { category: Categories.SUGGESTED, name: "Recentes" },
  { category: Categories.SMILEYS_PEOPLE, name: "Carinhas e pessoas" },
  { category: Categories.ANIMALS_NATURE, name: "Animais e natureza" },
  { category: Categories.FOOD_DRINK, name: "Comida e bebida" },
  { category: Categories.TRAVEL_PLACES, name: "Viagem e lugares" },
  { category: Categories.ACTIVITIES, name: "Atividades" },
  { category: Categories.OBJECTS, name: "Objetos" },
  { category: Categories.SYMBOLS, name: "Símbolos" },
  { category: Categories.FLAGS, name: "Bandeiras" },
];

export const Picker = ({ onPick, autoFocus = true, width = 352, height = 420 }: { onPick: (emoji: string) => void; autoFocus?: boolean; width?: number | string; height?: number }) => {
  const choice = useTheme();
  return (
    <EmojiPicker
      className="emoji-picker"
      width={width}
      height={height}
      theme={resolvedTheme(choice ?? loadTheme()) === "light" ? Theme.LIGHT : Theme.DARK}
      emojiStyle={EmojiStyle.TWITTER}
      lazyLoadEmojis
      autoFocusSearch={autoFocus}
      searchPlaceholder="Buscar emoji"
      searchClearButtonLabel="Limpar"
      previewConfig={{ showPreview: false }}
      skinTonePickerLocation={SkinTonePickerLocation.SEARCH}
      suggestedEmojisMode={SuggestionMode.RECENT}
      categories={EMOJI_CATEGORIES}
      onEmojiClick={(picked) => onPick(picked.emoji)}
    />
  );
};
