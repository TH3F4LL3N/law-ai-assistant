import React, { useState, useEffect, useRef } from 'react';
import type { Law, ChatMessage } from '../types';
import { chatWithLaw, summarizeDocumentForDossier } from '../services/geminiService';
import { extractTextFromPdf } from '../utils/fileUtils';
import Icon from './Icon';

declare const marked: any;

interface DossierPanelProps {
    dossier: Law[];
    onRemoveFromDossier: (index: number) => void;
    onAddToDossier: (law: Law) => void;
}

const DossierPanel: React.FC<DossierPanelProps> = ({ dossier, onRemoveFromDossier, onAddToDossier }) => {
    const [selectedLaw, setSelectedLaw] = useState<Law | null>(null);
    const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
    const [chatInput, setChatInput] = useState('');
    const [isChatLoading, setIsChatLoading] = useState(false);
    const [isProcessingPdf, setIsProcessingPdf] = useState(false);
    const [pdfError, setPdfError] = useState<string | null>(null);

    const chatContainerRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
    }, [chatHistory, isChatLoading]);

    const handleSelectLaw = (law: Law) => {
        setSelectedLaw(law);
        setChatHistory([]); // Reset chat history when a new law is selected
    };

    const handleSendMessage = async () => {
        if (!chatInput.trim() || !selectedLaw) return;

        const newUserMessage: ChatMessage = { role: 'user', text: chatInput };
        const newHistory = [...chatHistory, newUserMessage];
        setChatHistory(newHistory);
        setChatInput('');
        setIsChatLoading(true);

        try {
            const modelResponse = await chatWithLaw(selectedLaw, newHistory, chatInput);
            const newModelMessage: ChatMessage = { role: 'model', text: modelResponse };
            setChatHistory(prev => [...prev, newModelMessage]);
        } catch (error) {
            console.error("Chat error:", error);
            const errorMessage: ChatMessage = { role: 'model', text: "Désolé, une erreur est survenue lors de la communication avec l'assistant." };
            setChatHistory(prev => [...prev, errorMessage]);
        } finally {
            setIsChatLoading(false);
        }
    };
    
    const handleFileImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setIsProcessingPdf(true);
        setPdfError(null);
        
        try {
            if (file.type !== 'application/pdf') {
                throw new Error("Veuillez sélectionner un fichier PDF.");
            }

            const fullText = await extractTextFromPdf(file);
            const summary = await summarizeDocumentForDossier(fullText);
            
            const newLaw: Law = {
                title: file.name.replace('.pdf', ''),
                summary,
                fullText
            };
            onAddToDossier(newLaw);
            
        } catch (error) {
            console.error("PDF processing error:", error);
            setPdfError(error instanceof Error ? error.message : "Erreur lors du traitement du PDF.");
        } finally {
            setIsProcessingPdf(false);
             // Reset file input to allow uploading the same file again
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    return (
        <div className="lg:col-span-3 bg-gray-800 p-6 rounded-xl shadow-2xl flex flex-col min-h-0">
            <div className="flex justify-between items-center mb-4 flex-shrink-0">
                <h2 className="text-2xl font-bold text-gray-200">Dossier Juridique</h2>
                <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isProcessingPdf}
                    className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2 px-3 rounded-lg transition text-sm disabled:opacity-50 disabled:cursor-wait"
                >
                    <Icon name={isProcessingPdf ? 'spinner' : 'upload'} className={`w-4 h-4 ${isProcessingPdf ? 'animate-spin' : ''}`} />
                    <span>Importer un PDF</span>
                </button>
                 <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileImport}
                    className="hidden"
                    accept="application/pdf"
                />
            </div>
            
            {isProcessingPdf && <p className="text-sm text-blue-400 mb-2 text-center">Traitement du PDF en cours...</p>}
            {pdfError && <p className="text-sm text-red-400 mb-2 text-center">{pdfError}</p>}
            
            <div className="flex-shrink-0 bg-gray-900 rounded-lg p-4 overflow-y-auto mb-4 max-h-64">
                {dossier.length === 0 ? (
                    <p className="text-gray-500 text-sm">Les lois que vous sauvegardez ou importez apparaîtront ici.</p>
                ) : (
                    <ul className="space-y-2">
                        {dossier.map((law, index) => (
                            <li key={index} className={`p-3 rounded-lg flex justify-between items-center transition-colors ${selectedLaw?.title === law.title ? 'bg-blue-900/50' : 'bg-gray-700'}`}>
                                <button onClick={() => handleSelectLaw(law)} className="text-left flex-grow mr-2 overflow-hidden">
                                    <span className="font-semibold text-blue-400 block truncate">{law.title}</span>
                                    <span className="text-xs text-gray-400 block truncate">{law.summary}</span>
                                </button>
                                <button onClick={() => onRemoveFromDossier(index)} className="text-red-400 hover:text-red-300 flex-shrink-0">
                                    <Icon name="trash" className="w-4 h-4"/>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            
            {selectedLaw ? (
                 <div className="border-t-2 border-gray-700 pt-4 flex flex-col flex-grow min-h-0">
                    <h3 className="text-lg font-bold text-gray-100 mb-2 truncate flex-shrink-0">Chat: {selectedLaw.title}</h3>
                    <div ref={chatContainerRef} className="flex-grow bg-gray-900 rounded-lg p-3 mb-3 overflow-y-auto min-h-0">
                        {chatHistory.length === 0 ? (
                            <p className="text-gray-500 text-sm">Posez une question sur ce texte de loi.</p>
                        ) : (
                            <div className="space-y-4">
                                {chatHistory.map((msg, index) => (
                                    <div key={index} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                        <div className={`max-w-xs md:max-w-sm lg:max-w-md p-3 rounded-lg ${msg.role === 'user' ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300'}`}>
                                            <div className="prose prose-invert prose-sm max-w-none prose-p:my-0" dangerouslySetInnerHTML={{ __html: marked.parse(msg.text) }}></div>
                                        </div>
                                    </div>
                                ))}
                                {isChatLoading && (
                                     <div className="flex justify-start">
                                        <div className="p-3 rounded-lg bg-gray-700 text-gray-300">
                                            <Icon name="spinner" className="w-5 h-5 animate-spin" />
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                    <div className="flex gap-2 flex-shrink-0">
                        <input
                            type="text"
                            value={chatInput}
                            onChange={(e) => setChatInput(e.target.value)}
                            onKeyPress={(e) => e.key === 'Enter' && !isChatLoading && handleSendMessage()}
                            placeholder="Votre question ici..."
                            className="flex-grow p-2 bg-gray-700 text-gray-200 rounded-lg border-2 border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            disabled={isChatLoading}
                        />
                        <button onClick={handleSendMessage} disabled={isChatLoading || !chatInput.trim()} className="bg-blue-600 text-white font-bold py-2 px-4 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed">
                            Envoyer
                        </button>
                    </div>
                 </div>
            ) : (
                <div className="border-t-2 border-gray-700 pt-4 flex-grow flex items-center justify-center">
                    <p className="text-gray-500">Sélectionnez une loi dans le dossier pour commencer à chatter.</p>
                </div>
            )}
        </div>
    );
};

export default DossierPanel;