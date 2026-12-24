import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Box, Typography, TextField, Button, Paper, InputAdornment,
    IconButton, Chip, CircularProgress,
    Dialog, DialogTitle, DialogContent, DialogActions, LinearProgress,
    Checkbox, FormControlLabel
} from '@mui/material';
import {
    Search as SearchIcon, SmartToy as AIIcon, AutoStories as ArticleIcon,
    FolderOpen as FolderIcon, TrendingUp as TrendIcon,
    Description as DocIcon, School as SchoolIcon,
    AccountBalance as MuseumIcon, Gavel as PolicyIcon,
    Assessment as ReportIcon, Lightbulb as InsightIcon,
    PictureAsPdf as PdfIcon, Close as CloseIcon,
    Category as CatIcon, Update as UpdateIcon,
    ArrowForward as ArrowIcon, CloudUpload as UploadIcon,
    Delete as DeleteIcon
} from '@mui/icons-material';
import {
    getCategories, searchKB, getKBStats, getPopularArticles,
    processOCR, saveDocument, deleteDocument, getKbFileDownloadUrl
} from '../../services/kbService';
import { useUser } from '../../contexts/UserContext';

const ICON_MAP = {
    Assessment: <ReportIcon />, TrendingUp: <TrendIcon />, Gavel: <PolicyIcon />,
    AccountBalance: <MuseumIcon />, Lightbulb: <InsightIcon />, School: <SchoolIcon />,
    Article: <ArticleIcon />, FolderOpen: <FolderIcon />
};

const KBHome = () => {
    const navigate = useNavigate();
    const user = useUser();
    const [searchQuery, setSearchQuery] = useState('');
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchResults, setSearchResults] = useState(null);
    const [searching, setSearching] = useState(false);
    const [stats, setStats] = useState(null);
    const [popularDocs, setPopularDocs] = useState([]);

    // Upload State
    const [uploadModalOpen, setUploadModalOpen] = useState(false);
    const [uploadingFiles, setUploadingFiles] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [uploadStatus, setUploadStatus] = useState('');
    const fileInputRef = useRef(null);
    const [isDragging, setIsDragging] = useState(false);

    // Live search suggestions
    const [suggestions, setSuggestions] = useState([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [suggestionsLoading, setSuggestionsLoading] = useState(false);
    const debounceRef = useRef(null);
    const searchBoxRef = useRef(null);

    const [allowDuplicate, setAllowDuplicate] = useState(false);

    useEffect(() => {
        Promise.all([
            getCategories().then(res => setCategories(res.data?.data || [])).catch(console.error),
            getKBStats().then(res => setStats(res.data?.data || null)).catch(console.error),
            getPopularArticles().then(res => setPopularDocs(res.data?.data || [])).catch(console.error),
        ]).finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
                setShowSuggestions(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const refreshStats = () => {
        getKBStats().then(res => setStats(res.data?.data || null)).catch(console.error);
    };

    const handleBulkUpload = async (e) => {
        const files = Array.from(e.target.files);
        if (!files.length) return;

        setUploadingFiles(true);
        setUploadProgress(0);
        let completed = 0;
        let failed = 0;
        let lastErrorMsg = '';

        const CONCURRENCY = 3;
        for (let i = 0; i < files.length; i += CONCURRENCY) {
            const chunk = files.slice(i, i + CONCURRENCY);
            setUploadStatus(`Memproses... (${completed}/${files.length})`);

            await Promise.all(chunk.map(async (file) => {
                try {
                    const formData = new FormData();
                    formData.append('documentFiles', file);
                    formData.append('options', JSON.stringify({ documentType: 'auto', mode: 'insight', skipDuplicateCheck: allowDuplicate }));

                    const uploadRes = await processOCR(formData);
                    const newDoc = uploadRes.data?.data;
                    const docData = Array.isArray(newDoc) ? newDoc[0] : newDoc;

                    if (docData && docData.id) {
                        await saveDocument(docData.id);
                    }
                } catch (err) {
                    console.error(`Failed uploading ${file.name}:`, err);
                    failed++;
                    lastErrorMsg = err.response?.data?.message || err.message;
                } finally {
                    completed++;
                    setUploadProgress((completed / files.length) * 100);
                    setUploadStatus(`Memproses... (${completed}/${files.length})`);
                }
            }));
        }

        if (fileInputRef.current) fileInputRef.current.value = '';
        setUploadingFiles(false);

        if (failed === 0) {
            setUploadStatus('Upload selesai!');
            setTimeout(() => {
                setUploadModalOpen(false);
                refreshStats();
                navigate('/knowledge-base/files');
            }, 1000);
        } else {
            const successCount = files.length - failed;
            setUploadStatus(`${successCount} berhasil, ${failed} gagal. ${lastErrorMsg ? `Error: ${lastErrorMsg}` : ''}`);
            refreshStats();
        }
    };

    const handleSearchInput = (value) => {
        setSearchQuery(value);
        if (debounceRef.current) clearTimeout(debounceRef.current);
        if (!value.trim() || value.trim().length < 2) {
            setSuggestions([]); setShowSuggestions(false); return;
        }
        setSuggestionsLoading(true); setShowSuggestions(true);
        debounceRef.current = setTimeout(async () => {
            try {
                const res = await searchKB(value);
                const data = res.data?.data || {};
                const items = [];
                (data.articles || []).forEach(art => items.push({ type: 'article', title: art.title, subtitle: art.category?.name || art.summary, slug: art.slug }));
                (data.files || []).forEach(file => items.push({ type: 'file', title: file.fileName, subtitle: file.fileSize, id: file.id }));
                (data.documents || []).forEach(doc => items.push({ type: 'document', title: doc.fileName, subtitle: 'OCR Document' }));
                setSuggestions(items.slice(0, 8));
            } catch (err) { setSuggestions([]); } finally { setSuggestionsLoading(false); }
        }, 300);
    };

    const handleSuggestionClick = (item) => {
        setShowSuggestions(false);
        if (item.type === 'article') navigate(`/knowledge-base/articles/${item.slug}`);
        else if (item.type === 'file') window.open(getKbFileDownloadUrl(item.id), '_blank');
    };

    const handleSearch = async (e) => {
        if (e) e.preventDefault();
        setShowSuggestions(false);
        if (!searchQuery.trim()) { setSearchResults(null); return; }
        try {
            setSearching(true);
            const res = await searchKB(searchQuery);
            setSearchResults(res.data?.data || null);
        } catch (err) { console.error(err); } finally { setSearching(false); }
    };

    const handleDelete = async (e, fileId, fileName) => {
        e.stopPropagation();
        if (window.confirm(`Apakah Anda yakin ingin menghapus dokumen "${fileName}"? File fisik dan datanya akan dihapus permanen.`)) {
            try {
                await deleteDocument(fileId);
                getPopularArticles().then(res => setPopularDocs(res.data?.data || [])).catch(console.error);
                refreshStats();
            } catch (error) {
                console.error("Failed to delete document:", error);
                alert("Gagal menghapus dokumen: " + (error.response?.data?.message || error.message));
            }
        }
    };

    return (
        <Box sx={{ minHeight: 'calc(100vh - 140px)', bgcolor: '#F8FAFC', mt: '88px' }}>
            {/* Hero Section (Integrated with Quick Actions — No Double Header) */}
            <Box sx={{
                background: 'linear-gradient(135deg, #0E4378 0%, #1967B2 60%, #1E7AD0 100%)',
                pt: 6, pb: 8, px: 4, textAlign: 'center', position: 'relative', zIndex: 20
            }}>
                <Box sx={{ maxWidth: 720, mx: 'auto', position: 'relative', zIndex: 1 }}>
                    <Typography sx={{ fontSize: { xs: '26px', md: '34px' }, fontWeight: 800, color: 'white', mb: 1.5 }}>
                        Temukan Pengetahuan Anda
                    </Typography>
                    <Typography sx={{ fontSize: '15px', color: 'rgba(255,255,255,0.82)', mb: 4 }}>
                        Cari artikel, dokumen, laporan, atau tanya langsung ke AI Assistant
                    </Typography>

                    {/* Search Bar with Live Suggestions */}
                    <Box ref={searchBoxRef} sx={{ position: 'relative', maxWidth: 620, mx: 'auto' }}>
                        <Paper component="form" onSubmit={handleSearch} elevation={0} sx={{
                            display: 'flex', alignItems: 'center',
                            borderRadius: showSuggestions && suggestions.length > 0 ? '24px 24px 0 0' : '24px',
                            overflow: 'hidden', border: '2px solid rgba(255,255,255,0.25)',
                            transition: 'all 0.2s',
                            '&:focus-within': { borderColor: '#93C5FD', boxShadow: '0 4px 20px rgba(14,67,120,0.35)' }
                        }}>
                            <TextField
                                fullWidth placeholder="Cari dokumen, artikel, atau topik..."
                                autoComplete="off" value={searchQuery}
                                onChange={(e) => handleSearchInput(e.target.value)}
                                onFocus={() => { if (suggestions.length > 0) setShowSuggestions(true); }}
                                onKeyDown={(e) => { if (e.key === 'Escape') setShowSuggestions(false); }}
                                InputProps={{
                                    startAdornment: <InputAdornment position="start"><SearchIcon sx={{ color: '#94A3B8', ml: 1 }} /></InputAdornment>,
                                    endAdornment: searchQuery && (
                                        <InputAdornment position="end">
                                            <IconButton size="small" onClick={() => { setSearchQuery(''); setSuggestions([]); setShowSuggestions(false); setSearchResults(null); }}>
                                                <CloseIcon sx={{ fontSize: 18, color: '#94A3B8' }} />
                                            </IconButton>
                                        </InputAdornment>
                                    ),
                                    sx: { '& fieldset': { border: 'none' }, fontSize: '15px' }
                                }}
                                sx={{ flex: 1 }}
                            />
                            <Button type="submit" variant="contained" disabled={searching} sx={{
                                m: 0.5, px: 3, borderRadius: '20px', textTransform: 'none', fontWeight: 600,
                                background: 'linear-gradient(135deg, #1967B2, #328CDE)',
                                '&:hover': { background: 'linear-gradient(135deg, #0E4378, #1967B2)' }
                            }}>
                                {searching ? <CircularProgress size={20} sx={{ color: 'white' }} /> : 'Cari'}
                            </Button>
                        </Paper>

                        {showSuggestions && (suggestions.length > 0 || suggestionsLoading) && (
                            <Paper elevation={8} sx={{
                                position: 'absolute', top: '100%', left: 0, right: 0,
                                borderRadius: '0 0 16px 16px', border: '2px solid rgba(25,103,178,0.25)', borderTop: 'none',
                                bgcolor: 'white', zIndex: 9999, maxHeight: 400, overflowY: 'auto',
                                boxShadow: '0 8px 30px rgba(0,0,0,0.12)'
                            }}>
                                {suggestionsLoading && suggestions.length === 0 ? (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2.5, py: 2 }}>
                                        <CircularProgress size={18} sx={{ color: '#94A3B8' }} />
                                        <Typography sx={{ fontSize: '14px', color: '#94A3B8' }}>Mencari...</Typography>
                                    </Box>
                                ) : (
                                    suggestions.map((item, i) => (
                                        <Box key={i} onClick={() => handleSuggestionClick(item)}
                                            sx={{
                                                display: 'flex', alignItems: 'center', gap: 2,
                                                px: 2.5, py: 1.5, cursor: 'pointer', textAlign: 'left',
                                                borderTop: i > 0 ? '1px solid #F1F5F9' : 'none',
                                                transition: 'background 0.15s',
                                                '&:hover': { bgcolor: '#F8FAFC' },
                                                '&:last-child': { borderRadius: '0 0 14px 14px' }
                                            }}>
                                            {item.type === 'file' ? <PdfIcon sx={{ fontSize: 20, color: '#EF4444', flexShrink: 0 }} />
                                                : item.type === 'article' ? <ArticleIcon sx={{ fontSize: 20, color: '#1967B2', flexShrink: 0 }} />
                                                    : <SearchIcon sx={{ fontSize: 20, color: '#94A3B8', flexShrink: 0 }} />}
                                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                                <Typography sx={{ fontSize: '14px', color: '#1F2937', fontWeight: 500 }} noWrap>{item.title}</Typography>
                                                {item.subtitle && <Typography sx={{ fontSize: '12px', color: '#94A3B8' }} noWrap>{item.subtitle}</Typography>}
                                            </Box>
                                            <Typography sx={{ fontSize: '11px', color: '#CBD5E1', flexShrink: 0 }}>
                                                {item.type === 'article' ? 'Artikel' : item.type === 'file' ? 'File' : 'Dokumen'}
                                            </Typography>
                                        </Box>
                                    ))
                                )}
                                {!suggestionsLoading && suggestions.length > 0 && (
                                    <Box sx={{ px: 2.5, py: 1.5, borderTop: '1px solid #E2E8F0', display: 'flex', justifyContent: 'center' }}>
                                        <Button size="small" onClick={handleSearch} sx={{ fontSize: '12px', color: '#1967B2', textTransform: 'none' }}>
                                            Lihat semua hasil untuk "{searchQuery}"
                                        </Button>
                                    </Box>
                                )}
                            </Paper>
                        )}
                    </Box>

                    {/* Quick Action Pills inside Hero */}
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5, mt: 3.5, flexWrap: 'wrap' }}>
                        <Button variant="outlined" startIcon={<FolderIcon />}
                            onClick={() => navigate('/knowledge-base/files')}
                            sx={{
                                textTransform: 'none', fontWeight: 600, borderRadius: 5, fontSize: '13px', px: 2.5, py: 0.9,
                                borderColor: 'rgba(255,255,255,0.35)', color: 'white', bgcolor: 'rgba(255,255,255,0.08)',
                                '&:hover': { borderColor: 'white', bgcolor: 'rgba(255,255,255,0.18)' }
                            }}>
                            File Directory
                        </Button>
                        <Button variant="contained" startIcon={<UploadIcon />}
                            onClick={() => { setUploadModalOpen(true); setUploadStatus(''); setUploadProgress(0); }}
                            sx={{
                                textTransform: 'none', fontWeight: 600, borderRadius: 5, fontSize: '13px', px: 2.5, py: 0.9,
                                bgcolor: '#10B981', color: 'white', boxShadow: '0 4px 12px rgba(16,185,129,0.3)',
                                '&:hover': { bgcolor: '#059669' }
                            }}>
                            Quick Upload
                        </Button>
                        <Button variant="contained" startIcon={<AIIcon />}
                            onClick={() => navigate('/knowledge-base/ai-assistant')}
                            sx={{
                                textTransform: 'none', fontWeight: 600, borderRadius: 5, fontSize: '13px', px: 2.5, py: 0.9,
                                bgcolor: 'white', color: '#0E4378', boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                                '&:hover': { bgcolor: '#E1EFFA' }
                            }}>
                            Ask AI Assistant
                        </Button>
                    </Box>
                </Box>
            </Box>

            {/* Quick Statistics */}
            {stats && (
                <Box sx={{ maxWidth: 1200, mx: 'auto', px: 4, mt: 4, position: 'relative', zIndex: 1 }}>
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: '1fr 1fr 1fr 1fr' }, gap: 2 }}>
                        {[
                            { label: 'Total Dokumen', value: stats.totalDocuments, icon: <ArticleIcon />, color: '#1967B2' },
                            { label: 'Tipe Dokumen', value: stats.totalCategories, icon: <CatIcon />, color: '#0EA5E9' },
                            { label: 'Total File', value: stats.totalFiles, icon: <FolderIcon />, color: '#10B981' },
                            { label: 'Terakhir Update', value: stats.lastUpdated ? new Date(stats.lastUpdated).toLocaleDateString('id-ID') : '-', icon: <UpdateIcon />, color: '#F59E0B', isText: true },
                        ].map((stat, i) => (
                            <Paper key={i} elevation={0} sx={{
                                p: 2.5, borderRadius: 3, border: '1px solid #E2E8F0',
                                bgcolor: 'white', display: 'flex', alignItems: 'center', gap: 2,
                                transition: 'all 0.2s', '&:hover': { boxShadow: '0 4px 12px rgba(0,0,0,0.06)' }
                            }}>
                                <Box sx={{
                                    width: 44, height: 44, borderRadius: 2,
                                    bgcolor: `${stat.color}12`, color: stat.color,
                                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                                }}>
                                    {stat.icon}
                                </Box>
                                <Box>
                                    <Typography sx={{ fontSize: '12px', color: '#94A3B8', fontWeight: 500 }}>{stat.label}</Typography>
                                    <Typography sx={{ fontSize: stat.isText ? '16px' : '24px', fontWeight: 700, color: '#0F172A', lineHeight: 1.2 }}>
                                        {stat.value}
                                    </Typography>
                                </Box>
                            </Paper>
                        ))}
                    </Box>
                </Box>
            )}

            {/* Search Results */}
            {searchResults && (
                <Box sx={{ maxWidth: 1200, mx: 'auto', px: 4, py: 4 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
                        <Typography sx={{ fontSize: '20px', fontWeight: 700, color: '#0F172A' }}>
                            Hasil Pencarian: "{searchQuery}"
                        </Typography>
                        <Button size="small" onClick={() => { setSearchResults(null); setSearchQuery(''); }}>Tutup</Button>
                    </Box>
                    {searchResults.articles?.length > 0 && (
                        <Box sx={{ mb: 3 }}>
                            <Typography sx={{ fontSize: '14px', fontWeight: 600, color: '#64748B', mb: 1.5 }}>
                                Artikel ({searchResults.articles.length})
                            </Typography>
                            {searchResults.articles.map(art => (
                                <Paper key={art.id} elevation={0} onClick={() => navigate(`/knowledge-base/articles/${art.slug}`)} sx={{
                                    p: 2.5, mb: 1.5, borderRadius: 2, border: '1px solid #E2E8F0', cursor: 'pointer',
                                    '&:hover': { borderColor: '#1967B2', transform: 'translateX(4px)' }, transition: 'all 0.2s'
                                }}>
                                    <Typography sx={{ fontSize: '15px', fontWeight: 600, color: '#0F172A' }}>{art.title}</Typography>
                                    {art.summary && <Typography sx={{ fontSize: '13px', color: '#64748B', mt: 0.5 }}>{art.summary}</Typography>}
                                </Paper>
                            ))}
                        </Box>
                    )}
                    {searchResults.files?.length > 0 && (
                        <Box sx={{ mb: 3 }}>
                            <Typography sx={{ fontSize: '14px', fontWeight: 600, color: '#64748B', mb: 1.5 }}>File ({searchResults.files.length})</Typography>
                            {searchResults.files.map(file => (
                                <Paper key={file.id} elevation={0} onClick={() => window.open(getKbFileDownloadUrl(file.id), '_blank')}
                                    sx={{ p: 2, mb: 1, borderRadius: 2, border: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: 2, cursor: 'pointer', '&:hover': { borderColor: '#1967B2' } }}>
                                    <DocIcon sx={{ color: '#EF4444' }} />
                                    <Box sx={{ flex: 1 }}>
                                        <Typography sx={{ fontSize: '14px', fontWeight: 500 }}>{file.fileName}</Typography>
                                        <Typography sx={{ fontSize: '12px', color: '#94A3B8' }}>{file.fileSize}</Typography>
                                    </Box>
                                </Paper>
                            ))}
                        </Box>
                    )}
                    {searchResults.articles?.length === 0 && searchResults.files?.length === 0 && searchResults.documents?.length === 0 && (
                        <Typography sx={{ textAlign: 'center', color: '#94A3B8', py: 4 }}>Tidak ada hasil ditemukan</Typography>
                    )}
                </Box>
            )}

            {/* Categories Grid */}
            <Box sx={{ maxWidth: 1200, mx: 'auto', px: 4, py: 5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
                    <Box>
                        <Typography sx={{ fontSize: '22px', fontWeight: 700, color: '#0F172A' }}>
                            Kategori Topik
                        </Typography>
                        <Typography sx={{ fontSize: '14px', color: '#64748B', mt: 0.5 }}>
                            Telusuri pengetahuan berdasarkan kategori
                        </Typography>
                    </Box>
                </Box>

                {loading ? (
                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
                ) : (
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1fr' }, gap: 3 }}>
                        {categories.map((cat, i) => (
                            <Paper key={cat.id} elevation={0} className="fade-in-up"
                                onClick={() => navigate(`/knowledge-base/categories/${cat.slug}`)}
                                sx={{
                                    p: 3, borderRadius: 3, border: '1px solid #E2E8F0', cursor: 'pointer',
                                    transition: 'all 0.3s ease', animationDelay: `${i * 0.08}s`,
                                    '&:hover': {
                                        transform: 'translateY(-4px)',
                                        boxShadow: '0 12px 24px rgba(0,0,0,0.08)',
                                        borderColor: cat.color
                                    }
                                }}>
                                <Box sx={{
                                    width: 48, height: 48, borderRadius: 2, mb: 2,
                                    background: `${cat.color}12`, color: cat.color,
                                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                                }}>
                                    {ICON_MAP[cat.icon] || <ArticleIcon />}
                                </Box>
                                <Typography sx={{ fontSize: '16px', fontWeight: 600, color: '#0F172A', mb: 0.5 }}>
                                    {cat.name}
                                </Typography>
                                <Typography sx={{ fontSize: '13px', color: '#64748B', mb: 2, lineHeight: 1.5 }}>
                                    {cat.description}
                                </Typography>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <Chip label={`${cat.articleCount || 0} dokumen`} size="small" sx={{
                                        bgcolor: `${cat.color}10`, color: cat.color, fontWeight: 500, fontSize: '11px'
                                    }} />
                                    <Chip label="AI Ready" size="small" sx={{
                                        height: 20, fontSize: '10px', fontWeight: 600,
                                        bgcolor: '#E1EFFA', color: '#1967B2'
                                    }} />
                                </Box>
                            </Paper>
                        ))}
                    </Box>
                )}
            </Box>

            {/* Dokumen Terbaru */}
            {popularDocs.length > 0 && (
                <Box sx={{ maxWidth: 1200, mx: 'auto', px: 4, pb: 5 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
                        <Box>
                            <Typography sx={{ fontSize: '22px', fontWeight: 700, color: '#0F172A' }}>
                                Dokumen Terbaru
                            </Typography>
                            <Typography sx={{ fontSize: '14px', color: '#64748B', mt: 0.5 }}>
                                Dokumen yang baru saja di-scan dan disimpan
                            </Typography>
                        </Box>
                        <Button
                            endIcon={<ArrowIcon />}
                            onClick={() => navigate('/knowledge-base/files')}
                            sx={{
                                color: '#1967B2', fontWeight: 600, textTransform: 'none',
                                '&:hover': { bgcolor: '#E1EFFA' }
                            }}
                        >
                            Lihat Semua
                        </Button>
                    </Box>

                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
                        {popularDocs.map((doc) => (
                            <Paper key={doc.id} elevation={0}
                                onClick={() => navigate(`/knowledge-base/articles/doc-${doc.id}`)}
                                sx={{
                                    p: 2.5, borderRadius: 2, border: '1px solid #E2E8F0', cursor: 'pointer',
                                    display: 'flex', alignItems: 'center', gap: 2,
                                    transition: 'all 0.2s', overflow: 'hidden', position: 'relative',
                                    '&:hover': { borderColor: '#1967B2', transform: 'translateX(4px)', boxShadow: '0 4px 12px rgba(25,103,178,0.08)', '& .delete-btn': { opacity: 1 } }
                                }}>
                                <Box sx={{
                                    width: 40, height: 40, borderRadius: 2, flexShrink: 0,
                                    bgcolor: '#E1EFFA', color: '#1967B2',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                                }}>
                                    <DocIcon sx={{ fontSize: 20 }} />
                                </Box>
                                <Box sx={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                                    <Typography sx={{
                                        fontSize: '14px', fontWeight: 600, color: '#0F172A',
                                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
                                    }}>
                                        {doc.fileName}
                                    </Typography>
                                    <Typography sx={{
                                        fontSize: '12px', color: '#94A3B8',
                                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
                                    }}>
                                        {doc.documentType} • {doc.fileSize || 'N/A'} • {new Date(doc.scannedAt).toLocaleDateString('id-ID')}{doc.user?.name ? ` • oleh ${doc.user.name}` : ''}
                                    </Typography>
                                </Box>
                                {['admin', 'superadmin'].includes(user?.role) && (
                                    <IconButton
                                        className="delete-btn"
                                        size="small"
                                        sx={{ color: '#EF4444', opacity: 0, transition: 'opacity 0.2s', bgcolor: 'rgba(254,226,226,0.5)', '&:hover': { bgcolor: '#FEE2E2' }, flexShrink: 0 }}
                                        onClick={(e) => handleDelete(e, doc.id, doc.fileName)}
                                    >
                                        <DeleteIcon sx={{ fontSize: 16 }} />
                                    </IconButton>
                                )}
                                <Button size="small" sx={{ fontSize: '12px', color: '#1967B2', flexShrink: 0, minWidth: 'auto', whiteSpace: 'nowrap', textTransform: 'none' }}>
                                    Lihat <ArrowIcon sx={{ fontSize: 14, ml: 0.3 }} />
                                </Button>
                            </Paper>
                        ))}
                    </Box>
                </Box>
            )}

            {/* AI CTA Section */}
            <Box sx={{ maxWidth: 1200, mx: 'auto', px: 4, pb: 6 }}>
                <Paper elevation={0} sx={{
                    p: 5, borderRadius: 3, textAlign: 'center',
                    background: 'linear-gradient(135deg, #0E4378 0%, #0E4378 100%)',
                    position: 'relative', overflow: 'hidden'
                }}>
                    <Box sx={{
                        position: 'absolute', top: -50, right: -50, width: 200, height: 200,
                        borderRadius: '50%', background: 'rgba(255,255,255,0.05)'
                    }} />
                    <AIIcon sx={{ fontSize: 48, color: 'rgba(255,255,255,0.9)', mb: 2 }} />
                    <Typography sx={{ fontSize: '24px', fontWeight: 700, color: 'white', mb: 1 }}>
                        Tanya AI Assistant
                    </Typography>
                    <Typography sx={{ fontSize: '14px', color: 'rgba(255,255,255,0.75)', mb: 3, maxWidth: 500, mx: 'auto' }}>
                        Dapatkan insight, analisis, dan jawaban dari seluruh basis pengetahuan Anda menggunakan AI
                    </Typography>
                    <Button variant="contained" size="large" startIcon={<AIIcon />}
                        onClick={() => navigate('/knowledge-base/ai-assistant')}
                        sx={{
                            bgcolor: 'white', color: '#0E4378', fontWeight: 700, px: 4, py: 1.5,
                            borderRadius: 2, fontSize: '15px', textTransform: 'none',
                            '&:hover': { bgcolor: '#E1EFFA' }
                        }}>
                        Mulai Bertanya
                    </Button>
                </Paper>
            </Box>

            {/* Bulk Upload Modal */}
            <Dialog open={uploadModalOpen} onClose={() => !uploadingFiles && setUploadModalOpen(false)} maxWidth="sm" fullWidth>
                <DialogTitle sx={{ fontWeight: 700, pb: 1 }}>Upload & Process</DialogTitle>
                <DialogContent>
                    <Typography sx={{ color: '#64748B', mb: 2, fontSize: '14px' }}>
                        Pilih satu atau lebih dokumen (PDF, Gambar) untuk diekstrak dan disimpan langsung ke Knowledge Base.
                    </Typography>

                    <FormControlLabel
                        control={<Checkbox checked={allowDuplicate} onChange={(e) => setAllowDuplicate(e.target.checked)} disabled={uploadingFiles} sx={{ color: '#1967B2', '&.Mui-checked': { color: '#0E4378' } }} />}
                        label={<Typography sx={{ fontSize: '13px', color: '#475569' }}>Izinkan Duplikasi Dokumen (Abaikan pengecekan file yang sama)</Typography>}
                        sx={{ mb: 3 }}
                    />

                    <Box sx={{
                        border: `2px dashed ${isDragging ? '#1967B2' : '#CBD5E1'}`,
                        borderRadius: 2, p: 4, textAlign: 'center',
                        bgcolor: isDragging ? '#E1EFFA' : '#F8FAFC',
                        cursor: uploadingFiles ? 'not-allowed' : 'pointer',
                        transition: 'all 0.2s ease',
                        '&:hover': { borderColor: uploadingFiles ? '#CBD5E1' : '#1967B2', bgcolor: uploadingFiles ? '#F8FAFC' : '#E1EFFA' }
                    }}
                        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); !uploadingFiles && setIsDragging(true); }}
                        onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); }}
                        onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setIsDragging(false);
                            if (!uploadingFiles && e.dataTransfer.files?.length > 0) {
                                handleBulkUpload({ target: { files: e.dataTransfer.files } });
                            }
                        }}
                        onClick={() => !uploadingFiles && fileInputRef.current?.click()}>
                        <UploadIcon sx={{ fontSize: 48, color: isDragging ? '#1967B2' : '#94A3B8', mb: 1 }} />
                        <Typography sx={{ fontWeight: 600, color: '#475569' }}>Klik atau Drag & Drop file di sini</Typography>
                        <Typography sx={{ fontSize: '12px', color: '#94A3B8' }}>Mendukung multiple file upload</Typography>
                    </Box>
                    <input
                        type="file" multiple ref={fileInputRef} style={{ display: 'none' }}
                        onChange={handleBulkUpload} accept="image/*,.pdf"
                    />

                    {uploadingFiles && (
                        <Box sx={{ mt: 3 }}>
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                <Typography sx={{ fontSize: '13px', fontWeight: 600 }}>{uploadStatus}</Typography>
                                <Typography sx={{ fontSize: '13px', fontWeight: 600 }}>{Math.round(uploadProgress)}%</Typography>
                            </Box>
                            <LinearProgress variant="determinate" value={uploadProgress} sx={{ height: 8, borderRadius: 4 }} />
                        </Box>
                    )}

                    {!uploadingFiles && uploadStatus && (
                        <Typography sx={{ mt: 2, fontSize: '13px', color: uploadStatus.includes('gagal') ? '#EF4444' : '#10B981', textAlign: 'center', fontWeight: 600 }}>
                            {uploadStatus}
                        </Typography>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button onClick={() => setUploadModalOpen(false)} disabled={uploadingFiles} sx={{ color: '#64748B' }}>Tutup</Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default KBHome;
