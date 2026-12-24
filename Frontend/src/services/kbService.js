import axios from 'axios';

// Dynamic Base URL Resolution (matching apiService.js)
export const getApiBaseUrl = () => {
    const envUrl = import.meta.env.VITE_API_BASE_URL;
    if (envUrl && !envUrl.includes('localhost') && !envUrl.includes('127.0.0.1')) {
        return envUrl;
    }
    if (typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
        return `${window.location.protocol}//${window.location.host}/api`;
    }
    return envUrl || 'http://localhost:3001/api';
};

export const getKbFileDownloadUrl = (id) => `${getApiBaseUrl()}/kb/files/${id}/download`;

const kbApi = axios.create({
    baseURL: getApiBaseUrl(),
    withCredentials: true,
    headers: { 'Content-Type': 'application/json' }
});

// KB Categories
export const getCategories = () => kbApi.get('/kb/categories');
export const getCategoryArticles = (slug) => kbApi.get(`/kb/categories/${slug}/articles`);

// KB Articles
export const getArticle = (slug) => kbApi.get(`/kb/articles/${slug}`);
export const searchKB = (query) => kbApi.get(`/kb/search?q=${encodeURIComponent(query)}`);

// KB Dashboard
export const getKBStats = () => kbApi.get('/kb/stats');
export const getPopularArticles = () => kbApi.get('/kb/popular');

// KB Files
export const getFiles = (params) => kbApi.get('/kb/files', { params });
export const downloadFile = (id) => kbApi.get(`/kb/files/${id}/download`, { responseType: 'blob' });

// AI Chat
export const getChatSessions = () => kbApi.get('/chat/sessions');
export const createChatSession = (title, targetDocumentId = null) => kbApi.post('/chat/sessions', { title, targetDocumentId });
export const getChatMessages = (sessionId) => kbApi.get(`/chat/sessions/${sessionId}/messages`);
export const sendChatMessage = (sessionId, prompt) => kbApi.post(`/chat/sessions/${sessionId}/message`, { prompt });
export const deleteChatSession = (sessionId) => kbApi.delete(`/chat/sessions/${sessionId}`);

// OCR & Document Saving for Direct KB Uploads
export const processOCR = (formData) => kbApi.post('/ocr/process', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
export const saveDocument = (id) => kbApi.post(`/documents/${id}/save`, {});
export const deleteDocument = (id) => kbApi.delete(`/documents/${id}`);

export default kbApi;
