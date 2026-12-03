
import { getSettings } from './actions/getSettings';
import { updateSettings } from './actions/updateSettings';
import { testEmailConnection } from './actions/testEmailConnection';
import { testEmail } from './actions/testEmail';

/**
 * Settings API handler
 */
const settingsApi = async (body: any, path?: string) => {
  
  // Handle test email endpoint specifically
  if (path === '/api/settings/test/email') {
    return await testEmail(body);
  }
  
  // Handle regular settings API with action-based routing
  const action = body?.action;

  switch (action) {
    case 'getSettings':
      return await getSettings();
    
    case 'updateSettings':
      return await updateSettings(body.data);
    
    case 'testEmailConnection':
      return await testEmailConnection(body.data);
    
    default:
      console.error('Unknown action:', action);
      return {
        status: 400,
        json: { success: false, message: 'Unknown action' },
      };
  }
};

export default settingsApi;