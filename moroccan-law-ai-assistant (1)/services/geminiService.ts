import { GoogleGenAI, Type } from "@google/genai";
import type { UploadedFile, SearchResult, GroundingSource, Law, ChatMessage } from '../types';

const getAiClient = () => {
  const apiKey = localStorage.getItem('gemini_api_key');
  if (!apiKey) {
    throw new Error("API Key not found. Please set it in the app settings.");
  }
  return new GoogleGenAI({ apiKey });
}

const model = 'gemini-2.5-pro';

const generateContentWithFiles = async (
  systemInstruction: string,
  userInput: string,
  files: UploadedFile[],
  config?: any
) => {
  const ai = getAiClient();
  const fileParts = files.map(file => ({
    inlineData: {
      mimeType: file.type,
      data: file.base64,
    },
  }));

  const textPart = {
    text: `PROBLÉMATIQUE / SUJET DE L'UTILISATEUR:\n\n${userInput}`
  };

  const contents = {
      parts: [textPart, ...fileParts],
  };

  const finalConfig = {
    systemInstruction,
    ...config,
  };

  const response = await ai.models.generateContent({
    model,
    contents,
    config: finalConfig,
  });

  return response;
};

export const generateSolution = async (problem: string, files: UploadedFile[]) => {
  const systemInstruction = `Vous êtes un assistant juridique expert spécialisé en droit des affaires marocain, parlant couramment le français. Votre tâche est d'analyser le problème de l'utilisateur et de fournir une réponse complète, bien structurée et académique. Toutes les affirmations juridiques doivent être étayées par des citations précises du droit marocain (codes, articles, décrets, etc.). Structurez votre réponse de manière claire, comme pour un mémoire de master, en utilisant le format Markdown (titres, listes, gras).`;

  const response = await generateContentWithFiles(systemInstruction, problem, files);
  return response.text;
};

export const generatePlan = async (topic: string, files: UploadedFile[]): Promise<string[]> => {
  const systemInstruction = `Vous êtes un expert en planification académique spécialisé en droit des affaires marocain. Créez un plan détaillé pour une dissertation ou une présentation sur le sujet de l'utilisateur. Le plan doit être logique, complet et suivre une structure académique standard (par exemple, introduction, parties principales, sous-parties, conclusion). Répondez UNIQUEMENT avec l'objet JSON demandé. Le plan doit être en français.`;
  
  const config = {
    responseMimeType: "application/json",
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        plan: {
          type: Type.ARRAY,
          items: {
            type: Type.STRING,
            description: "Un élément du plan, qui peut être un titre de partie principale ou une sous-partie.",
          },
        },
      },
      required: ['plan'],
    },
  };

  const response = await generateContentWithFiles(systemInstruction, topic, files, config);
  const jsonText = response.text.trim();
  try {
    const parsed = JSON.parse(jsonText);
    return parsed.plan || [];
  } catch (error) {
    console.error("Failed to parse plan JSON:", error);
    return ["Erreur: Le plan généré n'est pas au format valide."];
  }
};

export const summarizeText = async (text: string, files: UploadedFile[]) => {
  const systemInstruction = `Vous êtes un expert en synthèse de documents juridiques. Résumez le texte/documents fournis de manière concise et claire, en extrayant les points les plus importants pour un étudiant en master de droit des affaires marocain. Mettez en évidence les définitions clés, les obligations, les sanctions et les principes fondamentaux. La synthèse doit être en français et formatée en Markdown.`;

  const response = await generateContentWithFiles(systemInstruction, text, files);
  return response.text;
};

export const summarizeDocumentForDossier = async (documentText: string): Promise<string> => {
    const ai = getAiClient();
    const systemInstruction = `Vous êtes un assistant juridique. Votre tâche est de lire le long texte juridique suivant et de le résumer en 2-3 phrases concises. Capturez l'essence principale du document : de quel type de loi s'agit-il et quel est son objectif principal ? Répondez UNIQUEMENT avec le résumé, sans aucune phrase d'introduction.`;

    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash', // Use a fast model for this utility
        contents: `Texte à résumer : \n\n${documentText}`,
        config: {
            systemInstruction
        },
    });

    return response.text.trim();
};


export const searchLaws = async (query: string, language: string): Promise<SearchResult> => {
    const ai = getAiClient();
    const systemInstruction = `Vous êtes un assistant de recherche juridique spécialisé dans le droit marocain. Votre tâche est de trouver des textes de loi pertinents basés sur la requête de l'utilisateur en utilisant la recherche Google.
- La recherche doit être effectuée dans la langue spécifiée : ${language}.
- Votre réponse doit être UNIQUEMENT un bloc de code JSON formaté en Markdown. N'incluez aucun texte explicatif avant ou après le bloc de code.
- Le JSON doit contenir un seul objet avec une clé "laws".
- La valeur de "laws" doit être un tableau d'objets, où chaque objet représente une loi et contient les clés suivantes : "title" (string), "summary" (string), et "fullText" (string).
- NE PAS inventer de lois. Basez toutes les réponses sur les résultats de recherche fournis.

Exemple de format de réponse attendu :
\`\`\`json
{
  "laws": [
    {
      "title": "Titre de la Loi 1",
      "summary": "Résumé de la loi 1.",
      "fullText": "Texte complet de la loi 1."
    }
  ]
}
\`\`\``;

    const response = await ai.models.generateContent({
        model,
        contents: `Requête de recherche : "${query}"`,
        config: {
            systemInstruction,
            tools: [{googleSearch: {}}],
        },
    });
    
    const sources: GroundingSource[] = response.candidates?.[0]?.groundingMetadata?.groundingChunks
        ?.map((chunk: any) => chunk.web)
        .filter((web: any) => web && web.uri && web.title)
        .map((web: any) => ({ uri: web.uri, title: web.title })) || [];
    
    const uniqueSources = Array.from(new Map(sources.map(item => [item.uri, item])).values());

    const rawText = response.text;
    const jsonMatch = rawText.match(/```json\s*([\s\S]*?)\s*```/);

    if (!jsonMatch || !jsonMatch[1]) {
        console.error("Failed to find JSON block in model response. Raw text:", rawText);
        const errorLaw: Law = {
            title: "Erreur de Formatage de la Réponse",
            summary: "L'IA n'a pas renvoyé de réponse dans le format JSON attendu. Veuillez réessayer.",
            fullText: `Texte brut reçu (pour le débogage) :\n\n${rawText}`
        };
        return { laws: [errorLaw], sources: uniqueSources };
    }

    const jsonText = jsonMatch[1].trim();
    try {
        const parsed = JSON.parse(jsonText);
        return {
            laws: parsed.laws || [],
            sources: uniqueSources,
        };
    } catch (error) {
        console.error("Failed to parse search results JSON:", error, "Extracted text:", jsonText);
        const errorLaw: Law = {
            title: "Erreur de Formatage de la Réponse",
            summary: "L'IA a renvoyé une réponse qui n'a pas pu être traitée. Cela peut être dû à une requête complexe ou à un problème temporaire. Veuillez essayer de reformuler votre recherche.",
            fullText: `Texte JSON extrait (pour le débogage) :\n\n${jsonText}`
        };
        return {
            laws: [errorLaw],
            sources: uniqueSources,
        };
    }
};

export const translateText = async (text: string, targetLanguage: 'French' | 'Arabic' | 'English'): Promise<string> => {
    const ai = getAiClient();
    const systemInstruction = `You are a highly proficient translator. Translate the user's text into ${targetLanguage}. Respond ONLY with the translated text, with no additional commentary or formatting.`;
    
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash', // Using a fast model for quick translation
        contents: text,
        config: {
            systemInstruction,
            temperature: 0 // Be precise
        },
    });

    return response.text.trim();
};

export const chatWithLaw = async (law: Law, history: ChatMessage[], newQuestion: string): Promise<string> => {
    const ai = getAiClient();
    const systemInstruction = `Vous êtes un tuteur en droit marocain. Votre seule base de connaissances est le texte de loi suivant. Répondez aux questions de l'utilisateur en vous basant EXCLUSIVEMENT sur ce texte. Ne faites aucune référence à des connaissances externes. Soyez clair, concis et serviable.

--- DEBUT DU TEXTE DE LOI ---
Titre : ${law.title}
Résumé : ${law.summary}
Texte Complet : ${law.fullText}
--- FIN DU TEXTE DE LOI ---`;

    const conversationHistory = history.map(msg => 
        `${msg.role === 'user' ? 'Utilisateur' : 'Assistant'}: ${msg.text}`
    ).join('\n');

    const fullPrompt = `Voici l'historique de la conversation actuelle :\n${conversationHistory}\n\nNouvelle question de l'utilisateur: ${newQuestion}\n\nAssistant:`

    const response = await ai.models.generateContent({
        model,
        contents: fullPrompt,
        config: {
            systemInstruction
        },
    });

    return response.text;
};