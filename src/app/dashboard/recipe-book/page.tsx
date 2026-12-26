"use client";

import { useState, useEffect } from "react";
import { Loader2, BookOpen, Check, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { getTranslations, localeNames, locales, translateCategoryName, type Locale } from "@/lib/i18n";
import { WhiskLoader } from "@/components/shared/WhiskLoader";
import { BookPreview } from "@/components/recipe-book/BookPreview";
import { generateRecipeBookHTML } from "@/lib/recipe-book/document";
import type { BookOptions, BookRecipe } from "@/types/RecipeBook.types";
import type { RecipeWithRelations } from "@/types/database.types";

export default function RecipeBookPage() {
  const { locale, t } = useLanguage();
  const [recipes, setRecipes] = useState<RecipeWithRelations[]>([]);
  const [selectedRecipes, setSelectedRecipes] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  // Until the user chooses, the book follows the app language and uses that language's default title.
  const [chosenLanguage, setChosenLanguage] = useState<Locale | null>(null);
  const [customTitle, setCustomTitle] = useState<string | null>(null);
  const bookLanguage = chosenLanguage ?? locale;
  const bookText = getTranslations(bookLanguage);
  const bookTitle = customTitle ?? (bookLanguage === "de" ? "Familienrezepte" : "Family Recipes");
  const [dedication, setDedication] = useState("");
  const [paperSize, setPaperSize] = useState<"A4" | "Letter">("A4");
  const [duplex, setDuplex] = useState(false);
  const [photos, setPhotos] = useState<NonNullable<BookOptions["photos"]>>("all");
  const [order, setOrder] = useState<"title" | "category">("title");
  const [preview, setPreview] = useState<{ html: string; key: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const de = locale === "de";

  // Settings changes invalidate the snapshot; a new preview uses the latest choices.
  useEffect(() => { setPreview(null); }, [bookTitle, dedication, paperSize, duplex, photos, order, selectedRecipes, locale, bookLanguage]);

  useEffect(() => {
    let cancelled = false;
    async function loadRecipes() {
      try {
        const supabase = createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) throw new Error(t.auth.sessionExpired);
        const all: RecipeWithRelations[] = [];
        const batchSize = 250;
        for (let offset = 0; !cancelled; offset += batchSize) {
          const { data, error: queryError } = await supabase
            .from("recipes")
            .select("*, category:categories(*), images:recipe_images(*)")
            .eq("user_id", user.id)
            .eq("is_archived", false)
            .order("title")
            .order("id")
            .range(offset, offset + batchSize - 1);
          if (queryError) throw queryError;
          all.push(...(data || []));
          if (!data || data.length < batchSize) break;
        }
        if (!cancelled) setRecipes(all);
      } catch (error) {
        if (!cancelled) setError(error instanceof Error ? error.message : t.errors.generic);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    loadRecipes();
    return () => { cancelled = true; };
  }, [t.auth.sessionExpired, t.errors.generic]);

  const toggleRecipe = (id: string) => {
    const newSelected = new Set(selectedRecipes);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedRecipes(newSelected);
  };

  const selectAll = () => {
    if (selectedRecipes.size === recipes.length) {
      setSelectedRecipes(new Set());
    } else {
      setSelectedRecipes(new Set(recipes.map((r) => r.id)));
    }
  };

  const handleGenerate = async () => {
    if (selectedRecipes.size === 0) return;

    setIsGenerating(true);
    setError(null);
    setPreview(null);

    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error(t.auth.sessionExpired);
      }

      // Small batches avoid URL length and API row limits when selecting the whole library.
      const ids = Array.from(selectedRecipes);
      const ordered: BookRecipe[] = [];
      for (let offset = 0; offset < ids.length; offset += 50) {
        const { data, error: queryError } = await supabase
          .from("recipes")
          .select("*, category:categories(*), ingredients:recipe_ingredients(*), steps:recipe_steps(*), images:recipe_images(*)")
          .eq("user_id", user.id)
          .in("id", ids.slice(offset, offset + 50));
        if (queryError) throw queryError;
        ordered.push(...(data || []).map(recipe => ({
          ...recipe,
          category: recipe.category ? { ...recipe.category, name: translateCategoryName(recipe.category.name, bookText) } : null,
          images: [...recipe.images].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)),
        })));
      }
      if (!ordered.length) throw new Error(t.recipes.noRecipes);
      if (ordered.length !== selectedRecipes.size) throw new Error(de ? "Einige Rezepte sind nicht mehr verfügbar. Bitte lade die Seite neu." : "Some recipes are no longer available. Please reload the page.");
      ordered.sort((a, b) => (order === "category" ? (a.category?.name || "").localeCompare(b.category?.name || "", bookLanguage) : 0) || a.title.localeCompare(b.title, bookLanguage));
      setPreview({ html: generateRecipeBookHTML(ordered, { title: bookTitle, dedication, locale: bookLanguage, paperSize, duplex, photos }), key: Date.now() });
    } catch (error) {
      console.error("Error generating PDF:", error);
      setError(error instanceof Error ? error.message : t.errors.generic);
    } finally {
      setIsGenerating(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh]">
        <WhiskLoader />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-3xl text-warm-gray-700 mb-2">
          {t.recipeBook.title}
        </h1>
        <p className="text-warm-gray-500">
          {t.recipeBook.description}
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-8">
        {/* Settings */}
        <div className="md:col-span-1 space-y-6">
          <Card className="border-warm-gray-100">
            <CardHeader>
              <CardTitle className="font-display text-lg text-warm-gray-700">
                {locale === "de" ? "Bucheinstellungen" : "Book Settings"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <fieldset disabled={isGenerating} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">{t.recipeBook.bookTitle}</Label>
                <Input
                  id="title"
                  value={bookTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder={t.recipeBook.bookTitlePlaceholder}
                  className="border-warm-gray-200"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dedication">{t.recipeBook.dedication} ({t.common.optional})</Label>
                <Textarea
                  id="dedication"
                  value={dedication}
                  onChange={(e) => setDedication(e.target.value)}
                  placeholder={t.recipeBook.dedicationPlaceholder}
                  className="border-warm-gray-200 min-h-[80px]"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="language">{de ? "Sprache im Buch" : "Book language"}</Label>
                <select id="language" className="w-full rounded-md border border-warm-gray-200 bg-white p-2 text-sm" value={bookLanguage} onChange={e => setChosenLanguage(e.target.value as Locale)}>
                  {locales.map(language => <option key={language} value={language}>{localeNames[language]}</option>)}
                </select>
                <p className="text-xs text-warm-gray-500">{de ? "Für Überschriften wie «Zutaten» und «Zubereitung». Deine Rezepte werden nicht übersetzt." : "For headings such as “Ingredients” and “Method”. Your recipes are not translated."}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="paper">{de ? "Papierformat" : "Paper size"}</Label>
                <select id="paper" className="w-full rounded-md border border-warm-gray-200 bg-white p-2 text-sm" value={paperSize} onChange={e => setPaperSize(e.target.value as "A4" | "Letter")}><option>A4</option><option>Letter</option></select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="photos">{de ? "Fotos im gesamten Buch" : "Photos throughout the book"}</Label>
                <select id="photos" className="w-full rounded-md border border-warm-gray-200 bg-white p-2 text-sm" value={photos} onChange={e => setPhotos(e.target.value as NonNullable<BookOptions["photos"]>)}>
                  <option value="all">{de ? "Alle Fotos — automatisch anordnen" : "All photos — arrange automatically"}</option>
                  <option value="hero">{de ? "Nur das Hauptfoto je Rezept" : "Main photo per recipe"}</option>
                  <option value="none">{de ? "Ohne Fotos" : "No photos"}</option>
                </select>
                <p className="text-xs text-warm-gray-500">{de ? "Gilt für alle ausgewählten Rezepte. Lange Rezepte und zusätzliche Fotos erhalten automatisch weitere Seiten." : "Applies to every selected recipe. Long recipes and extra photos automatically get more pages."}</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="order">{de ? "Reihenfolge" : "Recipe order"}</Label>
                <select id="order" className="w-full rounded-md border border-warm-gray-200 bg-white p-2 text-sm" value={order} onChange={e => setOrder(e.target.value as "title" | "category")}>
                  <option value="title">{de ? "Alphabetisch" : "Alphabetical"}</option>
                  <option value="category">{de ? "Nach Kategorie, dann Titel" : "Category, then title"}</option>
                </select>
              </div>
              <label className="flex items-start gap-2 text-sm text-warm-gray-600">
                <Checkbox checked={duplex} onCheckedChange={value => setDuplex(value === true)} />
                {de ? "Gespiegelte Ränder für ein gebundenes Buch" : "Mirrored margins for a bound book"}
              </label>
              </fieldset>
            </CardContent>
          </Card>

          <Button
            onClick={handleGenerate}
            disabled={isGenerating || selectedRecipes.size === 0}
            className="w-full bg-peach-300 hover:bg-peach-400 text-warm-gray-700"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {t.recipeBook.generating}
              </>
            ) : (
              <>
                <Eye className="w-4 h-4 mr-2" />
                {de ? "Buchvorschau" : "Preview book"} ({selectedRecipes.size})
              </>
            )}
          </Button>
        </div>

        {/* Recipe Selection */}
        <div className="md:col-span-2">
          <Card className="border-warm-gray-100">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="font-display text-lg text-warm-gray-700">
                {t.recipeBook.selectRecipes}
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={selectAll}
                disabled={isGenerating}
                className="text-peach-600"
              >
                {selectedRecipes.size === recipes.length
                  ? t.recipeBook.deselectAll
                  : t.recipeBook.selectAll}
              </Button>
            </CardHeader>
            <CardContent>
              {recipes.length === 0 ? (
                <div className="text-center py-8 text-warm-gray-400">
                  <BookOpen className="w-12 h-12 mx-auto mb-3 text-warm-gray-300" />
                  <p>{t.recipes.noRecipes}</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[400px] overflow-y-auto">
                  {recipes.map((recipe) => (
                    <label
                      key={recipe.id}
                      className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors ${selectedRecipes.has(recipe.id)
                        ? "bg-peach-50 border border-peach-200"
                        : "hover:bg-warm-gray-50 border border-transparent"
                        }`}
                    >
                      <Checkbox
                        disabled={isGenerating}
                        checked={selectedRecipes.has(recipe.id)}
                        onCheckedChange={() => toggleRecipe(recipe.id)}
                        className="border-warm-gray-300 data-[state=checked]:bg-peach-400 data-[state=checked]:border-peach-400"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-warm-gray-700 truncate">
                          {recipe.title}
                        </p>
                        {recipe.category && (
                          <p className="text-sm text-warm-gray-400">
                            {recipe.category.icon} {translateCategoryName(recipe.category.name, t)}
                          </p>
                        )}
                      </div>
                      {selectedRecipes.has(recipe.id) && (
                        <Check className="w-5 h-5 text-peach-500" />
                      )}
                    </label>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
      {preview && <BookPreview key={preview.key} html={preview.html} locale={locale} onClose={() => setPreview(null)} />}
    </div>
  );
}
