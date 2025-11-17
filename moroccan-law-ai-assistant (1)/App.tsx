import React, { useState, useCallback, useRef, useEffect } from 'react';
import type { Tool, UploadedFile, SearchResult, HistoryEntry, Law } from './types';
import { fileToBase64 } from './utils/fileUtils';
import { generateSolution, generatePlan, summarizeText, searchLaws, translateText } from './services/geminiService';
import Icon from './components/Icon';
import DossierPanel from './components/DossierPanel';

declare const marked: any;

const toolConfig = {
    solver: {
        title: "Analyse de Problématique",
        placeholder: "Décrivez votre problématique juridique ici. Soyez aussi précis que possible...",
        action: generateSolution,
        icon: 'solver',
        buttonText: "Générer l'Analyse",
    },
    planner: {
        title: "Générateur de Plan",
        placeholder: "Entrez le sujet de votre dissertation ou présentation pour générer un plan détaillé...",
        action: generatePlan,
        icon: 'planner',
        buttonText: 'Générer le Plan',
    },
    summarizer: {
        title: "Synthèse de Texte",
        placeholder: "Collez un article de loi, un jugement, ou tout autre texte juridique à résumer...",
        action: summarizeText,
        icon: 'summarizer',
        buttonText: 'Générer la Synthèse',
    },
    searcher: {
        title: "Recherche de Lois",
        placeholder: "Que cherchez-vous ? Ex: 'Code de la famille article 51', 'responsabilité du vendeur'...",
        action: searchLaws,
        icon: 'search',
        buttonText: 'Rechercher',
    }
} as const;

const ApiKeySetup: React.FC<{ onKeySubmit: (key: string) => void }> = ({ onKeySubmit }) => {
    const [key, setKey] = useState('');

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (key.trim()) {
            onKeySubmit(key.trim());
        }
    };

    return (
        <div className="fixed inset-0 bg-gray-900 bg-opacity-90 flex items-center justify-center z-50">
            <div className="bg-gray-800 p-8 rounded-xl shadow-2xl w-full max-w-md mx-4">
                <h2 className="text-2xl font-bold text-white mb-4">Configuration Requise</h2>
                <p className="text-gray-400 mb-6">Veuillez entrer votre clé API Gemini pour commencer à utiliser l'assistant. Votre clé est stockée localement sur votre appareil et n'est jamais partagée.</p>
                <form onSubmit={handleSubmit}>
                    <input
                        type="password"
                        value={key}
                        onChange={(e) => setKey(e.target.value)}
                        placeholder="Entrez votre clé API Gemini"
                        className="w-full p-3 bg-gray-700 text-gray-200 rounded-lg border-2 border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                        type="submit"
                        className="w-full mt-4 bg-blue-600 text-white font-bold py-3 px-4 rounded-lg hover:bg-blue-700 transition"
                    >
                        Sauvegarder et Continuer
                    </button>
                </form>
            </div>
        </div>
    );
};


const ToolButton: React.FC<{
    toolName: Tool;
    activeTool: Tool;
    onClick: (tool: Tool) => void;
}> = ({ toolName, activeTool, onClick }) => {
    const isActive = activeTool === toolName;
    const config = toolConfig[toolName];
    return (
        <button
            onClick={() => onClick(toolName)}
            className={`flex-1 p-3 text-sm md:p-4 md:text-base font-semibold flex items-center justify-center gap-2 rounded-lg transition-all duration-300 transform focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-800 focus:ring-blue-500 ${isActive ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-700 text-gray-300 hover:bg-gray-600 hover:text-white'}`}
        >
            <Icon name={config.icon} className="w-5 h-5" />
            <span>{config.title}</span>
        </button>
    );
};

const App: React.FC = () => {
    const [apiKey, setApiKey] = useState<string | null>(null);
    const [activeTool, setActiveTool] = useState<Tool>('solver');
    const [userInput, setUserInput] = useState('');
    const [files, setFiles] = useState<UploadedFile[]>([]);
    const [output, setOutput] = useState<string | string[] | SearchResult | null>(null);
    const [history, setHistory] = useState<HistoryEntry[]>([]);
    const [dossier, setDossier] = useState<Law[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isTranslating, setIsTranslating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [searchLanguage, setSearchLanguage] = useState('Français');
    const fileInputRef = useRef<HTMLInputElement>(null);
    const sessionImportRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const storedKey = localStorage.getItem('gemini_api_key');
        if (storedKey) {
            setApiKey(storedKey);
        }
    }, []);

    const handleKeySubmit = (key: string) => {
        localStorage.setItem('gemini_api_key', key);
        setApiKey(key);
    };

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        if (event.target.files) {
            const fileList = Array.from(event.target.files);
            const newFiles: UploadedFile[] = await Promise.all(
                fileList.map(async (file: File) => {
                    const base64 = await fileToBase64(file);
                    return { name: file.name, type: file.type, size: file.size, base64 };
                })
            );
            setFiles(prev => [...prev, ...newFiles]);
        }
    };

    const removeFile = (index: number) => {
        setFiles(prev => prev.filter((_, i) => i !== index));
    };
    
    const handleGenerate = useCallback(async () => {
        if (!userInput.trim() && (activeTool !== 'summarizer' || files.length === 0)) {
            setError("Veuillez entrer une requête ou téléverser un fichier.");
            return;
        }
        setIsLoading(true);
        setError(null);
        setOutput(null);

        try {
            const action = toolConfig[activeTool].action;
            let result;
             if (activeTool === 'searcher') {
                result = await (action as typeof searchLaws)(userInput, searchLanguage);
            } else {
                result = await (action as typeof generateSolution)(userInput, files);
            }
            setOutput(result);
            setHistory(prev => [...prev, {tool: activeTool, input: userInput, output: result}]);
        } catch (err) {
            console.error(err);
            setError(err instanceof Error ? err.message : "Une erreur inattendue est survenue.");
        } finally {
            setIsLoading(false);
        }
    }, [userInput, files, activeTool, searchLanguage]);

    const handleTranslate = async (targetLanguage: 'French' | 'Arabic' | 'English') => {
        if (!userInput.trim()) return;
        setIsTranslating(true);
        setError(null);
        try {
            const translatedText = await translateText(userInput, targetLanguage);
            setUserInput(translatedText);
        } catch (err) {
            console.error("Translation error:", err);
            setError("La traduction a échoué.");
        } finally {
            setIsTranslating(false);
        }
    }
    
    const handleCopyToClipboard = () => {
        if (!output) return;
        let textToCopy = '';
        if (typeof output === 'string') {
            textToCopy = output;
        } else if (Array.isArray(output)) {
            textToCopy = output.join('\n');
        } else if (output && 'laws' in output) {
            textToCopy = output.laws.map(law => `## ${law.title}\n\n**Résumé:**\n${law.summary}\n\n**Texte Complet:**\n${law.fullText}`).join('\n\n---\n\n');
        }
        navigator.clipboard.writeText(textToCopy);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };
    
    const handleExportDocx = () => {
        if (!output) return;
        const docxConverter = (window as any).htmlDocx;
        if (!docxConverter) {
            setError("La librairie d'exportation de documents n'est pas encore chargée. Veuillez réessayer dans un instant.");
            console.error("html-docx-js-typescript library not found on window object.");
            return;
        }
        
        let contentAsHtml = '';
        const header = `<h1>Export - ${toolConfig[activeTool].title}</h1><p><strong>Requête:</strong> ${userInput}</p><hr>`;

        if (typeof output === 'string') {
            contentAsHtml = marked.parse(output);
        } else if (Array.isArray(output)) { 
            contentAsHtml = '<h2>Plan Détaillé</h2><ul>' + output.map(item => `<li>${item}</li>`).join('') + '</ul>';
        } else if (output && 'laws' in output) { 
            contentAsHtml = (output as SearchResult).laws.map(law => 
                `<h2>${law.title}</h2>
                 <h3>Résumé</h3>
                 ${marked.parse(law.summary)}
                 <h3>Texte Complet</h3>
                 <p>${law.fullText.replace(/\n/g, '<br>')}</p>`
            ).join('<hr>');
        }
        
        const fullHtml = header + contentAsHtml;

        const blob = docxConverter.asBlob(fullHtml, {
            title: `Export - ${toolConfig[activeTool].title}`,
            orientation: 'portrait',
        });
        
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'export_juridique.docx';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleExportFullReport = () => {
        if (history.length === 0) return;
        const docxConverter = (window as any).htmlDocx;
        if (!docxConverter) {
            setError("La librairie d'exportation de documents n'est pas encore chargée. Veuillez réessayer dans un instant.");
            console.error("html-docx-js-typescript library not found on window object.");
            return;
        }

        const title = `<h1>Rapport de Recherche Juridique</h1><p>Généré le: ${new Date().toLocaleString('fr-FR')}</p><hr>`;

        const body = history.map(entry => {
            let entryHtml = `<div style="margin-bottom: 2rem;"><h2>Outil: ${toolConfig[entry.tool].title}</h2>`;
            entryHtml += `<h3>Requête initiale:</h3><p>${entry.input}</p>`;
            entryHtml += `<h3>Résultat:</h3>`;

            const entryOutput = entry.output;
            if (typeof entryOutput === 'string') {
                entryHtml += marked.parse(entryOutput);
            } else if (Array.isArray(entryOutput)) {
                entryHtml += '<ul>' + entryOutput.map(item => `<li>${item}</li>`).join('') + '</ul>';
            } else if (entryOutput && typeof entryOutput === 'object' && 'laws' in entryOutput) {
                const searchResult = entryOutput as SearchResult;
                entryHtml += searchResult.laws.map(law =>
                    `<div style="border-left: 3px solid #4A5568; padding-left: 1rem; margin-bottom: 1rem;">
                     <h4>${law.title}</h4>
                     <h5>Résumé</h5>
                     ${marked.parse(law.summary)}
                     <h5>Texte Complet</h5>
                     <p style="white-space: pre-wrap; font-family: monospace; background-color: #f0f0f0; padding: 10px; border-radius: 5px;">${law.fullText}</p>
                     </div>`
                ).join('<hr style="border:0; border-top: 1px solid #ccc; margin: 1rem 0;">');

                if (searchResult.sources.length > 0) {
                     entryHtml += `<h5>Sources:</h5><ul>${searchResult.sources.map(s => `<li><a href="${s.uri}">${s.title}</a> (${s.uri})</li>`).join('')}</ul>`;
                }
            }
            entryHtml += `</div>`;
            return entryHtml;
        }).join('<br><hr style="page-break-before: always; border:0; border-top: 2px solid #2E3B4E;" /><br>');

        const fullHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body>${title}${body}</body></html>`;

        const blob = docxConverter.asBlob(fullHtml, {
            title: 'Rapport de Recherche Juridique Complet',
            orientation: 'portrait',
        });
        
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'rapport_juridique_complet.docx';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleNewSession = () => {
        if (window.confirm("Êtes-vous sûr de vouloir commencer une nouvelle session ? L'historique et le dossier actuels seront effacés.")) {
            setHistory([]);
            setOutput(null);
            setUserInput('');
            setFiles([]);
            setError(null);
            setDossier([]);
        }
    }

    const handleExportSession = () => {
        if (history.length === 0 && dossier.length === 0) return;
        
        const sessionData = { history, dossier };
        const blob = new Blob([JSON.stringify(sessionData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `session_juridique_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleImportSession = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const text = e.target?.result;
                if (typeof text !== 'string') throw new Error("Impossible de lire le fichier.");
                
                const data = JSON.parse(text);

                if (Array.isArray(data.history) && Array.isArray(data.dossier)) {
                    if (window.confirm("Êtes-vous sûr de vouloir remplacer la session actuelle ? Toute progression non sauvegardée sera perdue.")) {
                        setHistory(data.history);
                        setDossier(data.dossier);
                        setOutput(null);
                        setUserInput('');
                        setFiles([]);
                        setError(null);
                    }
                } else {
                    throw new Error("Le fichier de session est invalide ou corrompu.");
                }
            } catch (err) {
                console.error("Failed to import session:", err);
                setError(err instanceof Error ? err.message : "Une erreur est survenue lors de l'importation.");
            } finally {
                if (event.target) event.target.value = '';
            }
        };
        reader.onerror = () => setError("Erreur lors de la lecture du fichier de session.");
        reader.readAsText(file);
    };


    const handleAddToDossier = (law: Law) => {
        if (!dossier.some(d => d.title === law.title && d.fullText === law.fullText)) {
            setDossier(prev => [...prev, law]);
        }
    };

    const handleRemoveFromDossier = (index: number) => {
        setDossier(prev => prev.filter((_, i) => i !== index));
    };

    const handlePlanChange = (index: number, newText: string) => {
        if (Array.isArray(output)) {
            const newPlan = [...output];
            newPlan[index] = newText;
            setOutput(newPlan);
        }
    };
    
    const handleClearOutput = () => {
        setOutput(null);
    };

    const renderOutput = () => {
        if (isLoading) {
            return (
                <div className="flex items-center justify-center h-full">
                    <div className="text-center">
                        <Icon name="spinner" className="w-12 h-12 text-blue-500 animate-spin mx-auto"/>
                        <p className="mt-4 text-gray-400">L'IA réfléchit...</p>
                    </div>
                </div>
            );
        }
        if (!output) {
             return (
                <div className="flex items-center justify-center h-full">
                    <p className="text-gray-500">Le résultat de votre requête apparaîtra ici.</p>
                </div>
            );
        }
        if (activeTool === 'planner' && Array.isArray(output)) {
            return (
                <ul className="space-y-2">
                    {output.map((item, index) => (
                        <li key={index} className="flex items-start">
                            <span className="mr-2 text-blue-400">&bull;</span>
                            <div
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) => handlePlanChange(index, e.currentTarget.innerText)}
                                className="flex-1 focus:outline-none focus:bg-gray-700 rounded p-1 -m-1"
                            >
                                {item}
                            </div>
                        </li>
                    ))}
                </ul>
            );
        }
        if (activeTool === 'searcher' && output && typeof output === 'object' && !Array.isArray(output) && 'laws' in output) {
            const searchResult = output as SearchResult;
            return (
                 <div className="space-y-6">
                    {searchResult.laws.map((law, index) => (
                        <div key={index} className="p-4 bg-gray-900 rounded-lg">
                            <h3 className="text-xl font-bold text-blue-400 mb-3">{law.title}</h3>
                            <h4 className="text-md font-semibold text-gray-300 mb-2">Résumé</h4>
                            <div className="prose prose-invert max-w-none prose-p:my-2" dangerouslySetInnerHTML={{ __html: marked.parse(law.summary) }} />
                            {law.fullText && (
                                <div className="mt-4">
                                     <h4 className="text-md font-semibold text-gray-300 mb-2">Texte Complet</h4>
                                     <div className="p-3 bg-gray-800 rounded-md text-sm text-gray-300 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono">{law.fullText}</div>
                                     <button onClick={() => handleAddToDossier(law)} className="mt-3 bg-green-600 hover:bg-green-500 text-white font-semibold py-1 px-3 rounded-lg text-xs transition inline-flex items-center gap-1">
                                        <Icon name="plus" className="w-4 h-4"/>
                                        Ajouter au Dossier
                                    </button>
                                </div>
                            )}
                        </div>
                    ))}
                    {searchResult.sources.length > 0 && (
                        <div className="mt-6 pt-4 border-t border-gray-700">
                            <h4 className="text-md font-semibold mb-2 text-gray-300">Sources</h4>
                            <ul className="list-disc pl-5 space-y-1 text-sm">
                                {searchResult.sources.map(source => (
                                    <li key={source.uri}>
                                        <a href={source.uri} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">{source.title}</a>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                 </div>
            );
        }

        if (typeof output === 'string') {
            return <div className="prose prose-invert max-w-none prose-p:text-gray-300 prose-headings:text-gray-100 prose-strong:text-white prose-ul:list-disc prose-ol:list-decimal" dangerouslySetInnerHTML={{ __html: marked.parse(output) }} />;
        }
        
        return null;
    };
    
    if (!apiKey) {
        return <ApiKeySetup onKeySubmit={handleKeySubmit} />;
    }

    const isSessionEmpty = history.length === 0 && dossier.length === 0;

    return (
        <div className="min-h-screen bg-gray-900 text-gray-200 font-sans">
            <div className="container mx-auto p-4 md:p-8">
                 <header className="text-center mb-8">
                    <h1 className="text-4xl md:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500">
                        Assistant Droit des Affaires
                    </h1>
                    <p className="text-gray-400 mt-2">Votre assistant IA pour le droit des affaires marocain</p>
                </header>
                
                <div className="flex flex-wrap justify-center mb-6 gap-2 md:gap-4">
                     <button onClick={handleNewSession} className="flex items-center gap-2 bg-red-600 hover:bg-red-500 text-white font-semibold py-2 px-4 rounded-lg transition text-sm">
                        <Icon name="newSession" className="w-5 h-5" />
                        <span>Nouvelle Session</span>
                    </button>
                    <button onClick={() => sessionImportRef.current?.click()} className="flex items-center gap-2 bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2 px-4 rounded-lg transition text-sm">
                        <Icon name="importSession" className="w-5 h-5" />
                        <span>Importer la Session</span>
                    </button>
                    <input type="file" ref={sessionImportRef} onChange={handleImportSession} className="hidden" accept="application/json" />
                     <button onClick={handleExportSession} disabled={isSessionEmpty} className="flex items-center gap-2 bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2 px-4 rounded-lg transition text-sm disabled:opacity-50 disabled:cursor-not-allowed">
                        <Icon name="save" className="w-5 h-5" />
                        <span>Sauvegarder la Session</span>
                    </button>
                     <button onClick={handleExportFullReport} disabled={history.length === 0} className="flex items-center gap-2 bg-green-600 hover:bg-green-500 text-white font-semibold py-2 px-4 rounded-lg transition text-sm disabled:opacity-50 disabled:cursor-not-allowed">
                        <Icon name="report" className="w-5 h-5" />
                        <span>Exporter le Rapport</span>
                    </button>
                </div>


                <main className="grid grid-cols-1 lg:grid-cols-12 gap-8" style={{height: 'calc(100vh - 240px)'}}>
                    <div className="lg:col-span-3 bg-gray-800 p-6 rounded-xl shadow-2xl flex flex-col">
                        <h2 className="text-2xl font-bold text-gray-200 mb-4">Historique de Session</h2>
                        <div className="flex-grow bg-gray-900 rounded-lg p-4 overflow-y-auto space-y-3">
                           {history.length === 0 ? (
                               <p className="text-gray-500 text-sm">Votre historique apparaîtra ici.</p>
                           ) : (
                               history.map((entry, index) => (
                                   <div key={index} className="p-3 bg-gray-700 rounded-lg">
                                       <div className="flex items-center gap-2 text-blue-400 font-bold">
                                            <Icon name={toolConfig[entry.tool].icon} className="w-4 h-4"/>
                                            <span className="text-sm">{toolConfig[entry.tool].title}</span>
                                       </div>
                                       <p className="text-xs text-gray-300 mt-1 truncate">{entry.input}</p>
                                   </div>
                               ))
                           )}
                        </div>
                    </div>

                    <div className="lg:col-span-6 bg-gray-800 p-6 rounded-xl shadow-2xl flex flex-col space-y-6">
                        {/* INPUT SECTION */}
                        <div className="flex flex-col space-y-4">
                            <div className="flex flex-col md:flex-row gap-2 bg-gray-900 p-2 rounded-xl">
                                {(Object.keys(toolConfig) as Tool[]).map(tool => (
                                    <ToolButton key={tool} toolName={tool} activeTool={activeTool} onClick={(t) => { setActiveTool(t); setOutput(null); }} />
                                ))}
                            </div>
                            
                            <textarea
                                value={userInput}
                                onChange={(e) => setUserInput(e.target.value)}
                                placeholder={toolConfig[activeTool].placeholder}
                                className="w-full h-40 p-4 bg-gray-700 text-gray-200 rounded-lg border-2 border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                            />

                             <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-semibold text-gray-400">Traduire en:</span>
                                    {(['French', 'Arabic', 'English'] as const).map(lang => (
                                        <button key={lang} onClick={() => handleTranslate(lang)} disabled={isTranslating || !userInput.trim()} className="px-3 py-1 bg-gray-700 text-gray-300 rounded-md text-xs hover:bg-gray-600 disabled:opacity-50">
                                            {lang === 'French' ? 'Français' : lang === 'Arabic' ? 'العربية' : 'English'}
                                        </button>
                                    ))}
                                </div>
                                {isTranslating && <Icon name="spinner" className="w-4 h-4 animate-spin text-blue-400"/>}
                            </div>
                            
                            {activeTool === 'searcher' && (
                                <fieldset>
                                    <legend className="text-sm font-semibold text-gray-300 mb-2">Langue de recherche</legend>
                                    <div className="flex items-center gap-4">
                                        {['Français', 'العربية', 'English'].map(lang => (
                                            <div key={lang}>
                                                <input type="radio" id={lang} name="language" value={lang} checked={searchLanguage === lang} onChange={() => setSearchLanguage(lang)} className="hidden"/>
                                                <label htmlFor={lang} className={`cursor-pointer px-4 py-2 rounded-md text-sm font-medium transition ${searchLanguage === lang ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>{lang}</label>
                                            </div>
                                        ))}
                                    </div>
                                </fieldset>
                            )}

                            {activeTool !== 'searcher' && (
                                <div>
                                    <div 
                                        className="border-2 border-dashed border-gray-600 rounded-lg p-4 text-center cursor-pointer hover:border-blue-500 hover:bg-gray-700/50 transition"
                                        onClick={() => fileInputRef.current?.click()}
                                    >
                                        <Icon name="upload" className="w-6 h-6 mx-auto text-gray-500 mb-2"/>
                                        <p className="text-sm text-gray-400">Cliquez pour téléverser des fichiers</p>
                                        <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" multiple />
                                    </div>
                                    {files.length > 0 && (
                                        <div className="mt-2 space-y-2">
                                            {files.map((file, index) => (
                                                <div key={index} className="flex items-center justify-between bg-gray-700 p-2 rounded-md">
                                                    <span className="text-sm truncate pr-2">{file.name}</span>
                                                    <button onClick={() => removeFile(index)} className="text-red-400 hover:text-red-300"><Icon name="trash" className="w-4 h-4"/></button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            <button
                                onClick={handleGenerate}
                                disabled={isLoading}
                                className="w-full bg-gradient-to-r from-blue-500 to-purple-600 text-white font-bold py-3 px-4 rounded-lg hover:from-blue-600 hover:to-purple-700 transition duration-300 ease-in-out transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                            >
                                {isLoading ? (
                                    <><Icon name="spinner" className="w-5 h-5 mr-2 animate-spin" /><span>Génération...</span></>
                                ) : (
                                    <><Icon name={toolConfig[activeTool].icon} className="w-5 h-5 mr-2" /><span>{toolConfig[activeTool].buttonText}</span></>
                                )}
                            </button>
                            {error && <p className="text-red-400 text-sm text-center">{error}</p>}
                        </div>

                        {/* OUTPUT SECTION */}
                        <div className="flex-grow flex flex-col min-h-0">
                             <div className="flex justify-between items-center mb-4 flex-shrink-0">
                                <h2 className="text-2xl font-bold text-gray-200">Résultat</h2>
                                {output && (
                                    <div className="flex items-center gap-2">
                                        <button onClick={handleClearOutput} className="p-2 bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-lg transition" aria-label="Effacer le résultat"><Icon name="clear" className="w-4 h-4" /></button>
                                        <button onClick={handleExportDocx} className="flex items-center gap-2 bg-gray-700 hover:bg-gray-600 text-gray-300 font-semibold py-2 px-3 rounded-lg transition text-sm"><Icon name="download" className="w-4 h-4" /><span>Exporter</span></button>
                                        <button onClick={handleCopyToClipboard} className="flex items-center gap-2 bg-gray-700 hover:bg-gray-600 text-gray-300 font-semibold py-2 px-3 rounded-lg transition text-sm">
                                            {copied ? <Icon name="check" className="w-5 h-5 text-green-400" /> : <Icon name="copy" className="w-5 h-5" />}
                                            <span>{copied ? 'Copié!' : 'Copier'}</span>
                                        </button>
                                    </div>
                                )}
                            </div>
                            <div className="flex-grow bg-gray-900 rounded-lg p-4 overflow-y-auto min-h-0">
                               {renderOutput()}
                            </div>
                        </div>
                    </div>

                    <DossierPanel dossier={dossier} onRemoveFromDossier={handleRemoveFromDossier} onAddToDossier={handleAddToDossier} />
                </main>
            </div>
        </div>
    );
};

export default App;