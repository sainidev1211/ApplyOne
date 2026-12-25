import { Navigate,useParams } from 'react-router-dom';
export default function ProgrammaticJobPage({isInternship=false}:{isInternship?:boolean}) {
 const {city='',role=''}=useParams();
 const params=new URLSearchParams({location:city.replaceAll('-',' '),q:isInternship?'':role.replaceAll('-',' '),type:isInternship?'INTERNSHIP':''});
 return <Navigate to={'/jobs?'+params.toString()} replace/>;
}
