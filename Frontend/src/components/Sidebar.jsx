import React, { useState, useEffect } from 'react';
import {
  Drawer,
  Box,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography,
  Chip,
  Collapse
} from '@mui/material';
import {
  Dashboard as DashboardIcon,
  CloudUpload as CloudUploadIcon,
  History as HistoryIcon,
  Settings as SettingsIcon,
  People as PeopleIcon,
  ToggleOn as ToggleOnIcon,
  Timeline as TimelineIcon,
  Shield as ShieldIcon,
  Description as DescriptionIcon,
  BarChart as BarChartIcon,
  AutoStories as KnowledgeBaseIcon,
  FolderOpen as FolderOpenIcon,
  SmartToy as SmartToyIcon,
  Explore as ExploreIcon,
  ExpandLess,
  ExpandMore
} from '@mui/icons-material';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import synchroScanLogo from '../assets/logo-synchro-scan.png';

const Sidebar = ({ drawerWidth, mobileOpen, handleDrawerToggle, user }) => {
  const location = useLocation();
  const isKbRoute = location.pathname.startsWith('/knowledge-base');
  const [kbMenuOpen, setKbMenuOpen] = useState(isKbRoute);

  useEffect(() => {
    if (isKbRoute) {
      setKbMenuOpen(true);
    }
  }, [isKbRoute]);

  const canAccessKB = user?.role === 'admin' || user?.features?.knowledgeBase === true;

  // Base user navigation
  const userNavItems = [
    { text: 'Dashboard', path: '/dashboard', icon: <DashboardIcon /> },
    { text: 'Upload Document', path: '/upload', icon: <CloudUploadIcon /> },
    { text: 'Scan History', path: '/history', icon: <HistoryIcon /> },
  ];

  // Dynamic Knowledge Base collapsible menu (shown only when feature toggle is enabled or admin)
  if (canAccessKB) {
    userNavItems.push({
      text: 'Knowledge Base',
      icon: <KnowledgeBaseIcon />,
      isCollapsible: true,
      children: [
        { text: 'Overview', path: '/knowledge-base', icon: <ExploreIcon /> },
        { text: 'File Directory', path: '/knowledge-base/files', icon: <FolderOpenIcon /> },
        { text: 'AI Assistant', path: '/knowledge-base/ai-assistant', icon: <SmartToyIcon /> },
      ],
    });
  }

  userNavItems.push({ text: 'Settings', path: '/settings', icon: <SettingsIcon /> });

  // Superadmin navigation
  const adminNavItems = [
    { text: 'Admin Dashboard', path: '/admin/dashboard', icon: <DashboardIcon /> },
  ];

  adminNavItems.push(
    { text: 'User Management', path: '/admin/users', icon: <PeopleIcon /> },
    { text: 'Feature Toggle', path: '/admin/features', icon: <ToggleOnIcon /> },
    { text: 'Activity Log', path: '/admin/activity', icon: <TimelineIcon /> },
    { text: 'Documents', path: '/admin/documents', icon: <DescriptionIcon /> },
    { text: 'System Settings', path: '/admin/settings', icon: <SettingsIcon /> },
    { text: 'Scan Statistics', path: '/admin/statistics', icon: <BarChartIcon /> }
  );

  const isSuperAdmin = user?.role === 'superadmin';
  const isVerificator = user?.role === 'verificator' || user?.role === 'admin';
  const navItems = isSuperAdmin ? adminNavItems : userNavItems;

  const drawerContent = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', bgcolor: 'white' }}>
      {/* Logo/Branding Section */}
      <Box sx={{
        px: 3,
        py: 2.5,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        borderBottom: '1px solid #E5E7EB',
        minHeight: 64
      }}>
        <Box
          component="img"
          src={synchroScanLogo}
          alt="Synchro Scan Logo"
          sx={{
            width: 40,
            height: 40,
            borderRadius: 1.5,
          }}
        />
        <Typography
          variant="h6"
          sx={{
            color: '#1F2937',
            fontWeight: 700,
            fontSize: '20px',
            lineHeight: '28px'
          }}
        >
          Synchro Scan
        </Typography>
      </Box>

      {/* Role Badge */}
      {isSuperAdmin && (
        <Box sx={{ px: 3, py: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
          <ShieldIcon sx={{ color: '#0E4378', fontSize: 18 }} />
          <Chip
            label="Super Admin"
            size="small"
            sx={{
              bgcolor: '#E1EFFA',
              color: '#0E4378',
              fontWeight: 600,
              fontSize: '11px',
              height: 24,
            }}
          />
        </Box>
      )}
      {isVerificator && !isSuperAdmin && (
        <Box sx={{ px: 3, py: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
          <ShieldIcon sx={{ color: '#2563EB', fontSize: 18 }} />
          <Chip
            label={user?.role === 'admin' ? 'Admin' : 'Verificator'}
            size="small"
            sx={{
              bgcolor: '#DBEAFE',
              color: '#2563EB',
              fontWeight: 600,
              fontSize: '11px',
              height: 24,
            }}
          />
        </Box>
      )}

      {/* Navigation Items */}
      <Box sx={{ flexGrow: 1, py: isSuperAdmin ? 1 : 3 }}>
        {isSuperAdmin && (
          <Typography sx={{ px: 3, py: 1, fontSize: '11px', fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Administration
          </Typography>
        )}
        <List sx={{ px: 1.5 }}>
          {navItems.map((item) => {
            if (item.isCollapsible) {
              const hasActiveChild = isKbRoute;
              return (
                <React.Fragment key={item.text}>
                  <ListItem disablePadding sx={{ mb: 0.5 }}>
                    <ListItemButton
                      onClick={() => setKbMenuOpen((prev) => !prev)}
                      sx={{
                        borderRadius: 1,
                        color: hasActiveChild ? '#0E4378' : '#374151',
                        bgcolor: hasActiveChild ? '#E1EFFA' : 'transparent',
                        '&:hover': {
                          bgcolor: hasActiveChild ? '#CBE2F6' : '#F9FAFB',
                        },
                        py: 1.5,
                        px: 2,
                      }}
                    >
                      <ListItemIcon sx={{
                        color: 'inherit',
                        minWidth: 40,
                        '& svg': { fontSize: 20 }
                      }}>
                        {item.icon}
                      </ListItemIcon>
                      <ListItemText
                        primary={item.text}
                        primaryTypographyProps={{
                          fontSize: '16px',
                          fontWeight: hasActiveChild ? 600 : 500,
                          lineHeight: '24px'
                        }}
                      />
                      {kbMenuOpen ? <ExpandLess fontSize="small" /> : <ExpandMore fontSize="small" />}
                    </ListItemButton>
                  </ListItem>

                  <Collapse in={kbMenuOpen} timeout="auto" unmountOnExit>
                    <List component="div" disablePadding sx={{ pl: 2, mb: 0.5 }}>
                      {item.children.map((child) => {
                        const isChildActive =
                          child.path === '/knowledge-base'
                            ? location.pathname === '/knowledge-base' ||
                            location.pathname.startsWith('/knowledge-base/categories/') ||
                            location.pathname.startsWith('/knowledge-base/articles/')
                            : location.pathname === child.path;

                        return (
                          <ListItem key={child.text} disablePadding sx={{ mb: 0.5 }}>
                            <ListItemButton
                              component={RouterLink}
                              to={child.path}
                              onClick={mobileOpen ? handleDrawerToggle : null}
                              sx={{
                                borderRadius: 1,
                                color: isChildActive ? 'white' : '#4B5563',
                                background: isChildActive
                                  ? 'linear-gradient(135deg, #1967B2 0%, #328CDE 100%)'
                                  : 'transparent',
                                boxShadow: isChildActive
                                  ? '0 2px 4px rgba(0, 0, 0, 0.1)'
                                  : 'none',
                                '&:hover': {
                                  bgcolor: isChildActive ? undefined : '#F9FAFB',
                                  background: isChildActive
                                    ? 'linear-gradient(135deg, #155899 0%, #0E4378 100%)'
                                    : undefined,
                                },
                                py: 1,
                                px: 2,
                              }}
                            >
                              <ListItemIcon sx={{
                                color: 'inherit',
                                minWidth: 34,
                                '& svg': { fontSize: 18 }
                              }}>
                                {child.icon}
                              </ListItemIcon>
                              <ListItemText
                                primary={child.text}
                                primaryTypographyProps={{
                                  fontSize: '14px',
                                  fontWeight: isChildActive ? 600 : 500,
                                  lineHeight: '20px'
                                }}
                              />
                            </ListItemButton>
                          </ListItem>
                        );
                      })}
                    </List>
                  </Collapse>
                </React.Fragment>
              );
            }

            const isActive = location.pathname === item.path;

            return (
              <ListItem key={item.text} disablePadding sx={{ mb: 0.5 }}>
                <ListItemButton
                  component={RouterLink}
                  to={item.path}
                  onClick={mobileOpen ? handleDrawerToggle : null}
                  sx={{
                    borderRadius: 1,
                    color: isActive ? 'white' : '#374151',
                    background: isActive
                      ? isSuperAdmin
                        ? 'linear-gradient(135deg, #0E4378 0%, #1967B2 100%)'
                        : 'linear-gradient(135deg, #1967B2 0%, #328CDE 100%)'
                      : 'transparent',
                    boxShadow: isActive
                      ? '0 2px 4px rgba(0, 0, 0, 0.1), 0 4px 6px rgba(0, 0, 0, 0.1)'
                      : 'none',
                    '&:hover': {
                      bgcolor: isActive ? undefined : '#F9FAFB',
                      background: isActive
                        ? isSuperAdmin
                          ? 'linear-gradient(135deg, #0B335C 0%, #135594 100%)'
                          : 'linear-gradient(135deg, #155899 0%, #0E4378 100%)'
                        : undefined,
                    },
                    py: 1.5,
                    px: 2,
                  }}
                >
                  <ListItemIcon sx={{
                    color: 'inherit',
                    minWidth: 40,
                    '& svg': { fontSize: 20 }
                  }}>
                    {item.icon}
                  </ListItemIcon>
                  <ListItemText
                    primary={item.text}
                    primaryTypographyProps={{
                      fontSize: '16px',
                      fontWeight: isActive ? 600 : 500,
                      lineHeight: '24px'
                    }}
                  />
                </ListItemButton>
              </ListItem>
            );
          })}
        </List>
      </Box>
    </Box>
  );

  return (
    <Box
      component="nav"
      sx={{ width: { sm: drawerWidth }, flexShrink: { sm: 0 } }}
      aria-label="navigation sidebar"
    >
      {/* Mobile Drawer */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={handleDrawerToggle}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', sm: 'none' },
          '& .MuiDrawer-paper': {
            boxSizing: 'border-box',
            width: drawerWidth,
            bgcolor: 'white',
            borderRight: '1px solid #E5E7EB'
          },
        }}
      >
        {drawerContent}
      </Drawer>

      {/* Desktop Drawer */}
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: 'none', sm: 'block' },
          '& .MuiDrawer-paper': {
            boxSizing: 'border-box',
            width: drawerWidth,
            bgcolor: 'white',
            borderRight: '1px solid #E5E7EB'
          },
        }}
        open
      >
        {drawerContent}
      </Drawer>
    </Box>
  );
};

export default Sidebar;
