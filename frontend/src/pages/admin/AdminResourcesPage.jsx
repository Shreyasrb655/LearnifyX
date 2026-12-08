import React, { useState, useEffect } from 'react';
import { Modal } from '../../components/ui/Modal.jsx';
import StackTable from '../../components/common/StackTable.jsx';
import { Library } from 'lucide-react';
import { AdminTitle } from '../../components/admin/AdminGame.jsx';
import { adminService } from '../../services/admin.service.js';
import api from '../../services/api.js';

export default function AdminResourcesPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({});


  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      let data;
      // Some endpoints might be under global space instead of adminService directly, or require specific handling
      if ('Resources' === 'Subjects') {
        const res = await api.get('/subjects');
        data = res.data.data;
      } else if ('Resources' === 'Topics') {
        const res = await api.get('/topics');
        data = res.data.data;
      } else {
        data = await adminService.getResources();
      }
      setItems(data?.students || data || []);
    } catch (err) {
      setError('Failed to fetch resources');
    } finally {
      setLoading(false);
    }
  };

  
  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await adminService.createResource(formData);
      setIsModalOpen(false);
      fetchData();
    } catch (err) {
      alert('Error saving resource: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this?')) return;
    try {
      await adminService.deleteResource(id);
      fetchData();
    } catch (err) {
      alert('Delete failed');
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading Resources...</div>;
  if (error) return <div className="p-8 text-center text-red-500">{error}</div>;

  return (
    <div className="admin-card p-4 sm:p-6">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <AdminTitle icon={Library} tone="amber" count={items.length}>Resources</AdminTitle>
        <button 
          onClick={() => { setFormData({}); setIsModalOpen(true); }}
          className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700"
        >
          Add New
        </button>
      </div>
      
      {items.length === 0 ? (
        <div className="text-center p-8 text-slate-500">No resources found.</div>
      ) : (
        <StackTable className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Name/Title</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id} className="border-b border-slate-100 dark:border-slate-700/50">
                  <td className="py-3 px-4"><span className="inline-flex rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-700 dark:bg-slate-700 dark:text-slate-200">#{item.id}</span></td>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-200">
                    {item.name || item.title || item.question_text || item.email || 'Untitled'}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button onClick={() => handleDelete(item.id)} className="text-red-500 hover:text-red-700 text-sm font-medium">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </StackTable>
      )}

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={`Add New Resource`}>
        <form onSubmit={handleSubmit}>
          
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Topic ID</label>
            <input 
              type="number" 
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              value={formData.topic_id || ''}
              onChange={e => setFormData({...formData, topic_id: e.target.value})}
              required={true}
            />
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Title</label>
            <input 
              type="text" 
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              value={formData.title || ''}
              onChange={e => setFormData({...formData, title: e.target.value})}
              required={true}
            />
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Type</label>
            <select 
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              value={formData.resource_type || ''}
              onChange={e => setFormData({...formData, resource_type: e.target.value})}
              required={true}
            >
              <option value="">Select...</option>
              <option value="VIDEO">Video</option><option value="ARTICLE">Article</option><option value="DOCUMENT">Document</option>
            </select>
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">URL</label>
            <input 
              type="text" 
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              value={formData.resource_url || ''}
              onChange={e => setFormData({...formData, resource_url: e.target.value})}
              required={true}
            />
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Difficulty</label>
            <select 
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              value={formData.difficulty || ''}
              onChange={e => setFormData({...formData, difficulty: e.target.value})}
              required={true}
            >
              <option value="">Select...</option>
              <option value="BEGINNER">Beginner</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 mt-6">
            <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-gray-500 hover:text-gray-700">Cancel</button>
            <button type="submit" className="px-4 py-2 bg-brand-600 text-white rounded hover:bg-brand-700">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
